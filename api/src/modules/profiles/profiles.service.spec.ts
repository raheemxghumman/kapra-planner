import { BadRequestException } from '@nestjs/common';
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

describe('ProfilesService', () => {
  let styleProfiles: {
    findOneBy: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let service: ProfilesService;

  beforeEach(() => {
    styleProfiles = {
      findOneBy: vi.fn().mockResolvedValue(makeStyle()),
      create: vi.fn((data: Partial<StyleProfile>) => data),
      // The database fills in the column defaults when a new row is saved.
      save: vi.fn(async (data: Partial<StyleProfile>) => makeStyle(data)),
    };
    service = new ProfilesService(
      styleProfiles as unknown as Repository<StyleProfile>,
      {} as unknown as Repository<MeasurementProfile>,
    );
  });

  describe('getStyleProfile', () => {
    it('creates a profile for the user the first time', async () => {
      styleProfiles.findOneBy.mockResolvedValue(null);
      const profile = await service.getStyleProfile('user-9');
      expect(styleProfiles.save).toHaveBeenCalledWith({ userId: 'user-9' });
      expect(profile).toMatchObject({ userId: 'user-9', budgetMin: 3000, budgetMax: 15000 });
    });

    it('returns the existing profile without saving a second one', async () => {
      const profile = await service.getStyleProfile('user-1');
      expect(styleProfiles.findOneBy).toHaveBeenCalledWith({ userId: 'user-1' });
      expect(profile.id).toBe('style-1');
      expect(styleProfiles.save).not.toHaveBeenCalled();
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

    it('accepts a minimum equal to the maximum', async () => {
      const profile = await service.updateStyleProfile('user-1', {
        budgetMin: 5000,
        budgetMax: 5000,
      });
      expect(profile).toMatchObject({ budgetMin: 5000, budgetMax: 5000 });
    });
  });
});
