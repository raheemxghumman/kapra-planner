import type { Repository } from 'typeorm';
import type { Product } from '../catalogue/entities/product.entity.js';
import type { ProductsService } from '../catalogue/products.service.js';
import type { SavedProduct } from './entities/saved-product.entity.js';
import { WishlistService } from './wishlist.service.js';

const makeSaved = (userId: string, productId: string, createdAt: string): SavedProduct =>
  ({
    userId,
    productId,
    createdAt: new Date(createdAt),
    product: { id: productId, title: `Title of ${productId}` } as Product,
  }) as SavedProduct;

describe('WishlistService', () => {
  /** Stands in for the saved_products table, so tests can check what is really stored. */
  let rows: SavedProduct[];
  let saved: { find: ReturnType<typeof vi.fn> };
  let productsService: { findById: ReturnType<typeof vi.fn> };
  let service: WishlistService;

  beforeEach(() => {
    rows = [
      makeSaved('user-1', 'old-kurta', '2026-11-01'),
      makeSaved('user-2', 'other-dress', '2026-11-02'),
      makeSaved('user-1', 'new-suit', '2026-11-03'),
    ];
    saved = {
      find: vi.fn(async (options: { where: { userId: string }; order?: { createdAt: 'DESC' } }) => {
        const own = rows.filter((row) => row.userId === options.where.userId);
        return options.order?.createdAt === 'DESC'
          ? own.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          : own;
      }),
    };
    productsService = { findById: vi.fn(async (id: string) => ({ id }) as Product) };
    service = new WishlistService(
      saved as unknown as Repository<SavedProduct>,
      productsService as unknown as ProductsService,
    );
  });

  describe('list', () => {
    it("returns only the user's own products, newest first", async () => {
      const products = await service.list('user-1');
      expect(products.map((product) => product.id)).toEqual(['new-suit', 'old-kurta']);
    });

    it('loads the brand with each product, because the cards show it', async () => {
      await service.list('user-1');
      expect(saved.find.mock.calls[0][0].relations).toEqual({ product: { brand: true } });
    });

    it('returns an empty list for a user who saved nothing', async () => {
      expect(await service.list('user-3')).toEqual([]);
    });
  });

  describe('ids', () => {
    it("returns only the ids of the user's own products", async () => {
      expect(await service.ids('user-2')).toEqual(['other-dress']);
    });

    it('reads only the id column and does not load the products', async () => {
      await service.ids('user-1');
      const options = saved.find.mock.calls[0][0];
      expect(options.select).toEqual({ productId: true });
      expect(options.relations).toBeUndefined();
    });
  });
});
