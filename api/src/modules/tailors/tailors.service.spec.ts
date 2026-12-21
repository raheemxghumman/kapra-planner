import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import type { User } from '../users/entities/user.entity.js';
import type { Review } from './entities/review.entity.js';
import type { TailorProfile } from './entities/tailor-profile.entity.js';
import type { TailorService } from './entities/tailor-service.entity.js';
import { TailorsService } from './tailors.service.js';

const makeReview = (overrides: Partial<Review> = {}): Review =>
  ({
    id: 'review-1',
    tailorId: 'tailor-1',
    rating: 5,
    comment: 'Perfect fitting',
    sentimentLabel: 'positive',
    isHidden: false,
    reply: null,
    createdAt: new Date('2026-12-01'),
    customer: { name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '03001234567' } as User,
    ...overrides,
  }) as Review;

describe('TailorsService reviews', () => {
  let reviews: { findAndCount: ReturnType<typeof vi.fn> };
  let visibleTailor: { id: string } | null;
  let service: TailorsService;

  beforeEach(() => {
    reviews = { findAndCount: vi.fn().mockResolvedValue([[makeReview()], 1]) };
    visibleTailor = { id: 'tailor-1' };
    // The query that finds only approved tailors; each step returns the same builder.
    const query = {
      innerJoin: vi.fn(() => query),
      where: vi.fn(() => query),
      select: vi.fn(() => query),
      andWhere: vi.fn(() => query),
      getOne: vi.fn(async () => visibleTailor),
    };
    service = new TailorsService(
      { createQueryBuilder: () => query } as unknown as Repository<TailorProfile>,
      {} as unknown as Repository<TailorService>,
      reviews as unknown as Repository<Review>,
    );
  });

  describe('listReviews', () => {
    it('asks only for visible reviews of that tailor, newest first', async () => {
      await service.listReviews('tailor-1', Object.assign(new PaginationQueryDto(), { page: 2 }));
      expect(reviews.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tailorId: 'tailor-1', isHidden: false },
          order: { createdAt: 'DESC' },
          skip: 24,
          take: 24,
        }),
      );
    });

    it("shows only the reviewer's first name, never their email or phone", async () => {
      const result = await service.listReviews('tailor-1', new PaginationQueryDto());
      const [review] = result.data;
      expect(review.customerName).toBe('Ayesha');
      expect(JSON.stringify(review)).not.toMatch(/Khan|ayesha@|0300/);
    });
  });

  describe('reviewsBySlug', () => {
    it('lists the reviews of a visible tailor', async () => {
      const result = await service.reviewsBySlug('silk-stitch', new PaginationQueryDto());
      expect(result.data).toHaveLength(1);
    });

    it('answers 404 for a tailor that is missing or not approved', async () => {
      visibleTailor = null;
      const list = service.reviewsBySlug('blocked-shop', new PaginationQueryDto());
      await expect(list).rejects.toThrow(NotFoundException);
      expect(reviews.findAndCount).not.toHaveBeenCalled();
    });
  });
});
