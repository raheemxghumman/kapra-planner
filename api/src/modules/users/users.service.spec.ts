import { ConflictException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum.js';
import { UserStatus } from '../../common/enums/user-status.enum.js';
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
  };
  let service: UsersService;

  beforeEach(() => {
    users = {
      existsBy: vi.fn().mockResolvedValue(false),
      create: vi.fn((data: Partial<User>) => data),
      save: vi.fn(async (data: Partial<User>) => ({ id: 'user-1', ...data }) as User),
    };
    service = new UsersService(users as unknown as Repository<User>);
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
  });
});
