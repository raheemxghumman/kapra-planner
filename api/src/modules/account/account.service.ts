import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { DataSource, type EntityManager } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum.js';
import {
  IMAGE_STORAGE,
  type ImageStorage,
} from '../../integrations/storage/image-storage.types.js';
import { PaymentPurpose } from '../payments/entities/payment.entity.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { User } from '../users/entities/user.entity.js';
import { UsersService } from '../users/users.service.js';

/** Bookings and orders this user takes part in: as the customer, the tailor or the brand. */
const MY_BOOKINGS = `(customer_id = $1 OR tailor_id IN (SELECT id FROM tailor_profiles WHERE user_id = $1))`;
const MY_ORDERS = `(customer_id = $1 OR brand_id IN (SELECT id FROM brands WHERE owner_id = $1))`;

/** Tables that hold only this person's data. Their rows are really deleted. */
const PERSONAL_TABLES = [
  'try_ons',
  'person_photos',
  'suggestion_feedback',
  'stylist_requests',
  'outfits',
  'saved_products',
  'style_profiles',
  'measurement_profiles',
  'notifications',
  'refresh_tokens',
];

/**
 * Deletes an account.
 *
 * Bookings, orders and payments also belong to the other side (a tailor's earnings, a brand's
 * sales), and deleting the user row would delete them too (ON DELETE CASCADE). So personal data
 * is deleted, and the user row stays without a name, email, phone or password.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(IMAGE_STORAGE) private readonly storage: ImageStorage,
    private readonly usersService: UsersService,
    private readonly payments: PaymentsService,
  ) {}

  async remove(user: User, password: string): Promise<void> {
    if (user.role === UserRole.Admin) {
      throw new ForbiddenException('Admin accounts cannot be deleted here');
    }
    const stored = await this.usersService.findByEmailWithPassword(user.email);
    // 400, not 401: a 401 would make the website think the session has expired.
    if (!stored || !(await bcrypt.compare(password, stored.passwordHash))) {
      throw new BadRequestException('Wrong password');
    }

    await this.requireNothingOpen(this.dataSource.manager, user.id);
    await this.closeUnpaidCheckouts(user.id);

    const images = await this.dataSource.transaction(async (manager) => {
      // Lock the user, then check again: a payment may have arrived in between.
      await manager.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [user.id]);
      await this.requireNothingOpen(manager, user.id);
      const publicIds = await this.listImages(manager, user.id);
      await this.erase(manager, user.id);
      return publicIds;
    });
    this.logger.log(`Account ${user.id} (${user.role}) deleted`);

    // Pictures last: if Cloudinary is down, the account is still deleted.
    const results = await Promise.allSettled(images.map((id) => this.storage.remove(id)));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed) this.logger.warn(`${failed} pictures of ${user.id} could not be removed`);
  }

  /** Someone is still waiting for clothes or money, so the account must stay until that is done. */
  private async requireNothingOpen(manager: EntityManager, userId: string): Promise<void> {
    const [open]: { bookings: number; orders: number }[] = await manager.query(
      `SELECT
         (SELECT count(*)::int FROM bookings WHERE ${MY_BOOKINGS}
            AND status IN ('requested', 'accepted', 'in_progress', 'ready')) AS bookings,
         (SELECT count(*)::int FROM orders WHERE ${MY_ORDERS}
            AND status IN ('paid', 'shipped')) AS orders`,
      [userId],
    );
    if (open.bookings + open.orders > 0) {
      throw new ConflictException(
        `You still have open work (bookings: ${open.bookings}, orders: ${open.orders}). Finish or cancel it first.`,
      );
    }
  }

  /** Unpaid bookings and orders: close the Stripe page, so nobody can pay for them later. */
  private async closeUnpaidCheckouts(userId: string): Promise<void> {
    const unpaid: { purpose: PaymentPurpose; id: string }[] = await this.dataSource.query(
      `SELECT 'booking' AS purpose, id FROM bookings WHERE ${MY_BOOKINGS} AND status = 'pending_payment'
       UNION ALL
       SELECT 'order' AS purpose, id FROM orders WHERE ${MY_ORDERS} AND status = 'pending_payment'`,
      [userId],
    );
    for (const { purpose, id } of unpaid) await this.payments.cancelPending(purpose, id);
  }

  private async listImages(manager: EntityManager, userId: string): Promise<string[]> {
    const rows: { id: string }[] = await manager.query(
      `SELECT public_id AS id FROM person_photos WHERE user_id = $1
       UNION ALL
       SELECT result_public_id FROM try_ons WHERE user_id = $1 AND result_public_id IS NOT NULL
       UNION ALL
       SELECT image->>'publicId' FROM tailor_profiles, jsonb_array_elements(gallery) AS image
         WHERE user_id = $1`,
      [userId],
    );
    return rows.map((row) => row.id).filter(Boolean);
  }

  private async erase(manager: EntityManager, userId: string): Promise<void> {
    const run = (sql: string) => manager.query(sql, [userId]);

    await run(
      `UPDATE bookings SET status = 'cancelled' WHERE ${MY_BOOKINGS} AND status = 'pending_payment'`,
    );
    await run(
      `UPDATE orders SET status = 'cancelled' WHERE ${MY_ORDERS} AND status = 'pending_payment'`,
    );

    for (const table of PERSONAL_TABLES) await run(`DELETE FROM ${table} WHERE user_id = $1`);

    // Shared records stay, without the personal details in them.
    await run(
      `UPDATE bookings SET address = NULL, measurements = NULL, notes = NULL WHERE customer_id = $1`,
    );
    await run(
      `UPDATE orders SET ship_name = 'Deleted user', ship_phone = '-', ship_address = '-'
       WHERE customer_id = $1`,
    );
    await run(`UPDATE messages SET body = 'Message removed' WHERE sender_id = $1`);

    // A tailor's shop closes, and a brand is free for the admin to link again.
    await run(
      `UPDATE tailor_services SET is_active = false
       WHERE tailor_id IN (SELECT id FROM tailor_profiles WHERE user_id = $1)`,
    );
    await run(
      `UPDATE tailor_profiles SET phone = '-', address = 'Closed', bio = NULL, gallery = '[]'
       WHERE user_id = $1`,
    );
    await run(`UPDATE brands SET owner_id = NULL WHERE owner_id = $1`);

    // "suspended" hides the shop and blocks every request; the email is free to register again.
    await run(
      `UPDATE users SET name = 'Deleted user', email = 'deleted-' || id || '@deleted.invalid',
         password_hash = '-', phone = NULL, city = NULL, status = 'suspended', deleted_at = now()
       WHERE id = $1`,
    );
  }
}
