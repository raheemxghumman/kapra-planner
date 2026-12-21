import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Not, type Repository } from 'typeorm';
import type { Geocoder } from '../../integrations/geocoding/geocoder.types.js';
import type { ImageStorage } from '../../integrations/storage/image-storage.types.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import type { Review } from './entities/review.entity.js';
import type { TailorProfile } from './entities/tailor-profile.entity.js';
import type { TailorService } from './entities/tailor-service.entity.js';
import { TailorPanelService } from './tailor-panel.service.js';
import type { TailorsService } from './tailors.service.js';

describe('TailorPanelService reviews', () => {
  let tailors: { findOneBy: ReturnType<typeof vi.fn> };
  let reviews: { findOne: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  let tailorsService: { listReviews: ReturnType<typeof vi.fn> };
  let service: TailorPanelService;

  beforeEach(() => {
    tailors = { findOneBy: vi.fn().mockResolvedValue({ id: 'tailor-1', userId: 'tailor-user' }) };
    reviews = {
      // Finds the review only for the tailor who owns it, like the real query.
      findOne: vi.fn(async ({ where }: { where: { id: string; tailor: { userId: string } } }) =>
        where.id === 'review-1' && where.tailor.userId === 'tailor-user'
          ? ({ id: 'review-1', reply: null, repliedAt: null } as Review)
          : null,
      ),
      save: vi.fn(async (review: Review) => review),
    };
    tailorsService = { listReviews: vi.fn().mockResolvedValue({ data: [], meta: {} }) };
    service = new TailorPanelService(
      tailors as unknown as Repository<TailorProfile>,
      {} as unknown as Repository<TailorService>,
      reviews as unknown as Repository<Review>,
      {} as Geocoder,
      {} as ImageStorage,
      tailorsService as unknown as TailorsService,
    );
  });

  describe('listReviews', () => {
    it("lists the reviews of the logged-in tailor's own shop", async () => {
      const query = new PaginationQueryDto();
      await service.listReviews('tailor-user', query);
      expect(tailors.findOneBy).toHaveBeenCalledWith({ userId: 'tailor-user' });
      expect(tailorsService.listReviews).toHaveBeenCalledWith('tailor-1', query);
    });

    it('asks the tailor to set up a shop first', async () => {
      tailors.findOneBy.mockResolvedValue(null);
      const list = service.listReviews('new-tailor', new PaginationQueryDto());
      await expect(list).rejects.toThrow(BadRequestException);
    });
  });
});
