import { ConflictException, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum.js';
import { UserStatus } from '../../common/enums/user-status.enum.js';
import { EmailBloomFilter } from './email-bloom-filter.js';
import { User } from './entities/user.entity.js';

export interface CreateUserData {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  phone?: string | null;
  city?: string | null;
}

/** PostgreSQL error 23505: a unique index (here, the email) already has this value. */
function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}

/** Data access for users. Other modules use this service instead of the repository directly. */
@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly emailFilter: EmailBloomFilter,
  ) {}

  /** Loads existing emails into the Bloom filter in the background, so startup is not delayed. */
  onApplicationBootstrap(): void {
    void this.loadEmailFilter().catch((error: Error) =>
      this.logger.warn(`Bloom filter not loaded, sign-up will ask PostgreSQL: ${error.message}`),
    );
  }

  async loadEmailFilter(pageSize = 1000): Promise<void> {
    if (!this.emailFilter.enabled || (await this.emailFilter.isLoaded())) return;
    const users = this.users;
    async function* pages() {
      for (let skip = 0; ; skip += pageSize) {
        const rows = await users.find({
          select: { id: true, email: true },
          order: { id: 'ASC' },
          skip,
          take: pageSize,
        });
        if (rows.length === 0) return;
        yield rows.map((row) => row.email);
      }
    }
    const count = await this.emailFilter.load(pages());
    this.logger.log(`Bloom filter loaded with ${count} emails`);
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  /** Includes the password hash, which is normally not selected. Only for login. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  async create(data: CreateUserData): Promise<User> {
    const email = data.email.toLowerCase();
    // "Definitely not registered" skips the lookup. "Maybe" (it could be a false positive) and
    // "unknown" (no Redis, or not loaded yet) still ask PostgreSQL, as before.
    const maybeTaken = (await this.emailFilter.mightContain(email)) !== false;
    if (maybeTaken && (await this.users.existsBy({ email }))) {
      throw new ConflictException('An account with this email already exists');
    }
    let user: User;
    try {
      user = await this.users.save(this.users.create({ ...data, email }));
    } catch (error) {
      // Two sign-ups with the same email at the same moment both pass the check above; the
      // unique index stops the second one, which gets the same 409 instead of a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
    await this.emailFilter.add(email);
    return user;
  }

  async updateProfile(
    id: string,
    data: Partial<Pick<User, 'name' | 'phone' | 'city'>>,
  ): Promise<User> {
    await this.users.update(id, data);
    return this.users.findOneByOrFail({ id });
  }

  async recordFailedLogin(user: User, maxAttempts: number, lockMinutes: number): Promise<void> {
    const attempts = user.failedLoginAttempts + 1;
    const lockedUntil =
      attempts >= maxAttempts ? new Date(Date.now() + lockMinutes * 60_000) : user.lockedUntil;
    await this.users.update(user.id, {
      failedLoginAttempts: attempts >= maxAttempts ? 0 : attempts,
      lockedUntil,
    });
  }

  async recordSuccessfulLogin(user: User): Promise<void> {
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.users.update(user.id, { failedLoginAttempts: 0, lockedUntil: null });
    }
  }
}
