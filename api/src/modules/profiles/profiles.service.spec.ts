import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { Gender } from '../catalogue/catalogue.enums.js';
import type { MeasurementProfile } from './entities/measurement-profile.entity.js';
import type { StyleProfile } from './entities/style-profile.entity.js';
import { ProfilesService } from './profiles.service.js';

const makeStyle = (overrides: Partial<StyleProfile> = {}): StyleProfile =>
  ({
    id: 'style-1',
    userId: 'user-1',
    gender: Gender.Women,
    budgetMin: 3000,
    budgetMax: 15000,
    ...overrides,
  }) as StyleProfile;

const makeMeasurement = (overrides: Partial<MeasurementProfile> = {}): MeasurementProfile =>
  ({
    id: 'mine',
    userId: 'user-1',
    label: 'My measurements',
    chest: 38,
    waist: 30,
    ...overrides,
  }) as MeasurementProfile;

describe('ProfilesService', () => {
  let styleProfiles: {
    findOneBy: ReturnType<typeof vi.fn>;
    findOneByOrFail: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let insert: { values: ReturnType<typeof vi.fn>; orIgnore: ReturnType<typeof vi.fn> };
  let measurements: {
    find: ReturnType<typeof vi.fn>;
    findOneBy: ReturnType<typeof vi.fn>;
    countBy: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let service: ProfilesService;

  beforeEach(() => {
    insert = { values: vi.fn(), orIgnore: vi.fn() };
    insert.values.mockReturnValue(insert);
    insert.orIgnore.mockReturnValue({ execute: vi.fn() });
    styleProfiles = {
      findOneBy: vi.fn().mockResolvedValue(makeStyle()),
      // The database fills in the column defaults when a new row is inserted.
      findOneByOrFail: vi.fn(async (where: Partial<StyleProfile>) => makeStyle(where)),
      create: vi.fn((data: Partial<StyleProfile>) => data),
      save: vi.fn(async (data: Partial<StyleProfile>) => makeStyle(data)),
      createQueryBuilder: vi.fn(() => ({ insert: () => insert })),
    };
    measurements = {
      find: vi.fn().mockResolvedValue([makeMeasurement()]),
      // Finds a row only if every given column matches, like the real query.
      findOneBy: vi.fn(async (where: Partial<MeasurementProfile>) => {
        const row = makeMeasurement();
        const columns = Object.keys(where) as (keyof MeasurementProfile)[];
        return columns.every((column) => row[column] === where[column]) ? row : null;
      }),
      countBy: vi.fn().mockResolvedValue(0),
      create: vi.fn((data: Partial<MeasurementProfile>) => ({ ...data })),
      save: vi.fn(async (data: MeasurementProfile) => data),
      remove: vi.fn(),
    };
    service = new ProfilesService(
      styleProfiles as unknown as Repository<StyleProfile>,
      measurements as unknown as Repository<MeasurementProfile>,
    );
  });

  describe('getStyleProfile', () => {
    it('creates a profile for the user the first time', async () => {
      styleProfiles.findOneBy.mockResolvedValue(null);
      const profile = await service.getStyleProfile('user-9');
      expect(insert.values).toHaveBeenCalledWith({ userId: 'user-9' });
      expect(insert.orIgnore).toHaveBeenCalled();
      expect(profile).toMatchObject({ userId: 'user-9', budgetMin: 3000, budgetMax: 15000 });
    });

    it('returns the row created by a request that got there first', async () => {
      styleProfiles.findOneBy.mockResolvedValue(null);
      // The insert is ignored because the other request already created the row.
      styleProfiles.findOneByOrFail.mockResolvedValue(makeStyle({ id: 'theirs' }));
      const profile = await service.getStyleProfile('user-1');
      expect(profile.id).toBe('theirs');
    });

    it('returns the existing profile without saving a second one', async () => {
      const profile = await service.getStyleProfile('user-1');
      expect(styleProfiles.findOneBy).toHaveBeenCalledWith({ userId: 'user-1' });
      expect(profile.id).toBe('style-1');
      expect(styleProfiles.save).not.toHaveBeenCalled();
      expect(styleProfiles.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('updateStyleProfile', () => {
    it('changes the given fields and keeps the others', async () => {
      const profile = await service.updateStyleProfile('user-1', { gender: Gender.Men });
      expect(profile).toMatchObject({ gender: Gender.Men, budgetMin: 3000, budgetMax: 15000 });
    });

    it('rejects a minimum budget above the maximum and saves nothing', async () => {
      const update = service.updateStyleProfile('user-1', { budgetMin: 9000, budgetMax: 5000 });
      await expect(update).rejects.toThrow(BadRequestException);
      expect(styleProfiles.save).not.toHaveBeenCalled();
    });

    it('checks a new minimum against the stored maximum when the maximum is left out', async () => {
      // Validated DTOs carry every optional field, set to undefined when it was not sent.
      const update = service.updateStyleProfile('user-1', {
        budgetMin: 50000,
        budgetMax: undefined,
      });
      await expect(update).rejects.toThrow(BadRequestException);
      expect(styleProfiles.save).not.toHaveBeenCalled();
    });

    it('keeps stored values for fields sent as undefined', async () => {
      const profile = await service.updateStyleProfile('user-1', {
        gender: Gender.Men,
        budgetMin: undefined,
      });
      expect(profile).toMatchObject({ gender: Gender.Men, budgetMin: 3000, budgetMax: 15000 });
    });

    it('accepts a minimum equal to the maximum', async () => {
      const profile = await service.updateStyleProfile('user-1', {
        budgetMin: 5000,
        budgetMax: 5000,
      });
      expect(profile).toMatchObject({ budgetMin: 5000, budgetMax: 5000 });
    });
  });

  describe('listMeasurements', () => {
    it("asks only for the user's own measurements, oldest first", async () => {
      await service.listMeasurements('user-1');
      expect(measurements.find).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        order: { createdAt: 'ASC' },
      });
    });
  });

  describe('createMeasurement', () => {
    it('saves the measurements under the logged-in user', async () => {
      const created = await service.createMeasurement('user-1', { label: 'Eid suit', chest: 38.5 });
      expect(created).toEqual({ label: 'Eid suit', chest: 38.5, userId: 'user-1' });
    });

    it('allows the tenth profile', async () => {
      measurements.countBy.mockResolvedValue(9);
      await service.createMeasurement('user-1', { label: 'Tenth' });
      expect(measurements.countBy).toHaveBeenCalledWith({ userId: 'user-1' });
      expect(measurements.save).toHaveBeenCalledTimes(1);
    });

    it('rejects the eleventh profile and saves nothing', async () => {
      measurements.countBy.mockResolvedValue(10);
      const create = service.createMeasurement('user-1', { label: 'Eleventh' });
      await expect(create).rejects.toThrow('You can keep up to 10 measurement profiles');
      expect(measurements.save).not.toHaveBeenCalled();
    });
  });

  describe('updateMeasurement', () => {
    it('changes the given fields and keeps the others', async () => {
      const updated = await service.updateMeasurement('user-1', 'mine', { waist: 31 });
      expect(updated).toEqual(makeMeasurement({ waist: 31 }));
    });

    it("answers 404 for another user's measurements and changes nothing", async () => {
      const update = service.updateMeasurement('user-2', 'mine', { waist: 31 });
      await expect(update).rejects.toThrow(NotFoundException);
      expect(measurements.save).not.toHaveBeenCalled();
    });
  });

  describe('deleteMeasurement', () => {
    it("deletes the user's own measurements", async () => {
      await service.deleteMeasurement('user-1', 'mine');
      expect(measurements.remove).toHaveBeenCalledWith(makeMeasurement());
    });

    it("answers 404 for another user's measurements and deletes nothing", async () => {
      await expect(service.deleteMeasurement('user-2', 'mine')).rejects.toThrow(NotFoundException);
      expect(measurements.remove).not.toHaveBeenCalled();
    });
  });

  describe('findOwnMeasurement', () => {
    it("gives the same error for a missing id and another user's id", async () => {
      const message = 'Measurement profile not found';
      await expect(service.findOwnMeasurement('user-1', 'missing')).rejects.toThrow(message);
      await expect(service.findOwnMeasurement('user-2', 'mine')).rejects.toThrow(message);
    });
  });
});
