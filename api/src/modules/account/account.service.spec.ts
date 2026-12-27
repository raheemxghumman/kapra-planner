import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { DataSource } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum.js';
import type { ImageStorage } from '../../integrations/storage/image-storage.types.js';
import type { PaymentsService } from '../payments/payments.service.js';
import type { User } from '../users/entities/user.entity.js';
import type { UsersService } from '../users/users.service.js';
import { AccountService } from './account.service.js';

const customer = { id: 'user-1', email: 'a@b.pk', role: UserRole.Customer } as User;

describe('AccountService', () => {
  const passwordHash = bcrypt.hashSync('right-password', 4);
  let open: { bookings: number; orders: number };
  let query: ReturnType<typeof vi.fn>;
  let transaction: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;
  let cancelPending: ReturnType<typeof vi.fn>;
  let service: AccountService;

  const statements = () => query.mock.calls.map(([sql]) => String(sql));

  beforeEach(() => {
    open = { bookings: 0, orders: 0 };
    query = vi.fn(async (sql: string) => {
      if (sql.includes('AS bookings')) return [open];
      if (sql.includes('AS purpose')) return [{ purpose: 'booking', id: 'unpaid-1' }];
      if (sql.includes('person_photos WHERE') && sql.includes('UNION'))
        return [{ id: 'photo-1' }, { id: 'result-1' }];
      return [];
    });
    const manager = { query };
    transaction = vi.fn(async (work: (m: typeof manager) => Promise<unknown>) => work(manager));
    remove = vi.fn().mockResolvedValue(undefined);
    cancelPending = vi.fn().mockResolvedValue(undefined);
    service = new AccountService(
      { query, manager, transaction } as unknown as DataSource,
      { remove, upload: vi.fn() } as unknown as ImageStorage,
      {
        findByEmailWithPassword: vi.fn().mockResolvedValue({ ...customer, passwordHash }),
      } as unknown as UsersService,
      { cancelPending } as unknown as PaymentsService,
    );
  });

  it('refuses a wrong password and changes nothing', async () => {
    await expect(service.remove(customer, 'wrong')).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('never deletes an admin', async () => {
    const admin = { ...customer, role: UserRole.Admin } as User;
    await expect(service.remove(admin, 'right-password')).rejects.toThrow(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    { bookings: 1, orders: 0 },
    { bookings: 0, orders: 2 },
  ])('refuses while work is open: %o', async (work) => {
    open = work;
    await expect(service.remove(customer, 'right-password')).rejects.toThrow(ConflictException);
    expect(transaction).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('keeps the user row and shared records, but removes the personal data', async () => {
    await service.remove(customer, 'right-password');
    const sql = statements().join('\n');
    expect(sql).toContain('DELETE FROM measurement_profiles');
    expect(sql).toContain("name = 'Deleted user'");
    expect(sql).not.toMatch(/DELETE FROM (users|bookings|orders|payments|reviews)\b/);
  });

  it('closes unpaid checkouts and removes the pictures', async () => {
    await service.remove(customer, 'right-password');
    expect(cancelPending).toHaveBeenCalledWith('booking', 'unpaid-1');
    expect(remove.mock.calls.flat()).toEqual(['photo-1', 'result-1']);
  });

  it('still succeeds when the picture service is down', async () => {
    remove.mockRejectedValue(new Error('offline'));
    await expect(service.remove(customer, 'right-password')).resolves.toBeUndefined();
  });
});
