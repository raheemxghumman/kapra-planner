import { ConflictException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum.js';
import { UserStatus } from '../../common/enums/user-status.enum.js';
import type { EmailBloomFilter } from './email-bloom-filter.js';
import type { User } from './entities/user.entity.js';
import { UsersService, type CreateUserData } from './users.service.js';

const newUser = (overrides: Partial<CreateUserData> = {}): CreateUserData => ({
  name: 'Ayesha Khan',
  email: 'Ayesha@Example.com',
  passwordHash: 'hash',
  role: UserRole.Customer,
  status: UserStatus.Active,
  ...overrides,
});

/** What TypeORM throws when PostgreSQL rejects a duplicate value. */
const duplicateEmailError = () =>
  new QueryFailedError(
    'INSERT INTO users',
    [],
    Object.assign(new Error('duplicate key'), { code: '23505' }),
  );

describe('UsersService', () => {
  let users: {
    existsBy: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
  };
  let emailFilter: {
    enabled: boolean;
    mightContain: ReturnType<typeof vi.fn>;
    add: ReturnType<typeof vi.fn>;
    isLoaded: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
  };
  let service: UsersService;

  beforeEach(() => {
    users = {
      existsBy: vi.fn().mockResolvedValue(false),
      create: vi.fn((data: Partial<User>) => data),
      save: vi.fn(async (data: Partial<User>) => ({ id: 'user-1', ...data }) as User),
      find: vi.fn().mockResolvedValue([]),
    };
    // null = "unknown", the answer without Redis.
    emailFilter = {
      enabled: true,
      mightContain: vi.fn().mockResolvedValue(null),
      add: vi.fn(),
      isLoaded: vi.fn().mockResolvedValue(false),
      load: vi.fn(async (pages: AsyncIterable<string[]>) => {
        let count = 0;
        for await (const page of pages) count += page.length;
        return count;
      }),
    };
    service = new UsersService(
      users as unknown as Repository<User>,
      emailFilter as unknown as EmailBloomFilter,
    );
  });

  describe('create', () => {
    it('stores the email in lowercase', async () => {
      const user = await service.create(newUser());
      expect(users.existsBy).toHaveBeenCalledWith({ email: 'ayesha@example.com' });
      expect(user.email).toBe('ayesha@example.com');
    });

    it('answers 409 for an email that is already registered', async () => {
      users.existsBy.mockResolvedValue(true);
      await expect(service.create(newUser())).rejects.toThrow(ConflictException);
      expect(users.save).not.toHaveBeenCalled();
    });

    it('answers 409, not 500, when a sign-up at the same moment saved the email first', async () => {
      users.save.mockRejectedValue(duplicateEmailError());
      await expect(service.create(newUser())).rejects.toThrow(ConflictException);
    });

    it('lets other database errors through', async () => {
      users.save.mockRejectedValue(new Error('database down'));
      await expect(service.create(newUser())).rejects.toThrow('database down');
    });

    it('skips the database lookup when the filter says "definitely not registered"', async () => {
      emailFilter.mightContain.mockResolvedValue(false);
      await service.create(newUser());
      expect(emailFilter.mightContain).toHaveBeenCalledWith('ayesha@example.com');
      expect(users.existsBy).not.toHaveBeenCalled();
      expect(users.save).toHaveBeenCalled();
    });

    it('still asks PostgreSQL when the filter says "maybe", because it can be a false positive', async () => {
      emailFilter.mightContain.mockResolvedValue(true);
      await service.create(newUser());
      expect(users.existsBy).toHaveBeenCalledWith({ email: 'ayesha@example.com' });
    });

    it('works as before when the filter is unknown (no Redis or not loaded)', async () => {
      users.existsBy.mockResolvedValue(true);
      await expect(service.create(newUser())).rejects.toThrow(ConflictException);
    });

    it('still answers 409 when the filter wrongly says "definitely not"', async () => {
      // e.g. Redis missed an add while it was down; the unique index is the safety net.
      emailFilter.mightContain.mockResolvedValue(false);
      users.save.mockRejectedValue(duplicateEmailError());
      await expect(service.create(newUser())).rejects.toThrow(ConflictException);
    });

    it('adds the email to the filter only after the user is saved', async () => {
      await service.create(newUser());
      expect(emailFilter.add).toHaveBeenCalledWith('ayesha@example.com');
      users.save.mockRejectedValue(new Error('database down'));
      emailFilter.add.mockClear();
      await expect(service.create(newUser())).rejects.toThrow();
      expect(emailFilter.add).not.toHaveBeenCalled();
    });
  });

  describe('loadEmailFilter', () => {
    it('loads every existing email, one page at a time', async () => {
      users.find
        .mockResolvedValueOnce([{ email: 'a@x.pk' }, { email: 'b@x.pk' }])
        .mockResolvedValueOnce([{ email: 'c@x.pk' }])
        .mockResolvedValueOnce([]);
      await service.loadEmailFilter(2);
      await expect(emailFilter.load.mock.results[0].value).resolves.toBe(3);
      expect(users.find).toHaveBeenNthCalledWith(2, expect.objectContaining({ skip: 2, take: 2 }));
    });

    it('does nothing without Redis', async () => {
      emailFilter.enabled = false;
      await service.loadEmailFilter();
      expect(users.find).not.toHaveBeenCalled();
      expect(emailFilter.load).not.toHaveBeenCalled();
    });

    it('does not load again when the filter is already loaded', async () => {
      emailFilter.isLoaded.mockResolvedValue(true);
      await service.loadEmailFilter();
      expect(emailFilter.load).not.toHaveBeenCalled();
    });
  });
});
