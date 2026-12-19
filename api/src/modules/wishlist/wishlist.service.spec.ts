import { NotFoundException } from '@nestjs/common';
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

/**
 * Imitates INSERT on a table whose primary key is (user, product): a second identical row is
 * an error, unless the query says ON CONFLICT DO NOTHING (orIgnore).
 */
const makeInsertBuilder = (rows: SavedProduct[]) => {
  let row: { userId: string; productId: string };
  let ignoreConflicts = false;
  const builder = {
    insert: () => builder,
    values: (values: typeof row) => {
      row = values;
      return builder;
    },
    orIgnore: () => {
      ignoreConflicts = true;
      return builder;
    },
    execute: async () => {
      const exists = rows.some(
        (saved) => saved.userId === row.userId && saved.productId === row.productId,
      );
      if (exists && !ignoreConflicts) throw new Error('duplicate key value');
      if (!exists) rows.push(makeSaved(row.userId, row.productId, '2026-11-04'));
    },
  };
  return builder;
};

describe('WishlistService', () => {
  /** Stands in for the saved_products table, so tests can check what is really stored. */
  let rows: SavedProduct[];
  let saved: {
    find: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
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
      createQueryBuilder: vi.fn(() => makeInsertBuilder(rows)),
      delete: vi.fn(async (where: Partial<SavedProduct>) => {
        // Like TypeORM: deletes every row that matches all the given columns.
        const columns = Object.keys(where) as (keyof SavedProduct)[];
        rows = rows.filter((row) => !columns.every((column) => row[column] === where[column]));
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

  describe('add', () => {
    it('saves the product for this user only', async () => {
      await service.add('user-1', 'shawl');
      expect(await service.ids('user-1')).toContain('shawl');
      expect(await service.ids('user-2')).not.toContain('shawl');
    });

    it('does nothing when the product is already saved', async () => {
      await service.add('user-1', 'shawl');
      await expect(service.add('user-1', 'shawl')).resolves.toBeUndefined();
      const ids = await service.ids('user-1');
      expect(ids.filter((id) => id === 'shawl')).toHaveLength(1);
    });

    it('lets two users save the same product', async () => {
      await service.add('user-2', 'old-kurta');
      expect(await service.ids('user-1')).toContain('old-kurta');
      expect(await service.ids('user-2')).toContain('old-kurta');
    });

    it('answers 404 and saves nothing when the product does not exist', async () => {
      productsService.findById.mockRejectedValue(new NotFoundException('Product not found'));
      await expect(service.add('user-1', 'missing')).rejects.toThrow(NotFoundException);
      expect(await service.ids('user-1')).not.toContain('missing');
    });
  });

  describe('remove', () => {
    it('removes one product and keeps the rest of the wishlist', async () => {
      await service.remove('user-1', 'old-kurta');
      expect(await service.ids('user-1')).toEqual(['new-suit']);
    });

    it("does not touch another user's copy of the same product", async () => {
      await service.add('user-2', 'old-kurta');
      await service.remove('user-1', 'old-kurta');
      expect(await service.ids('user-2')).toContain('old-kurta');
    });

    it('does nothing when the product was not saved', async () => {
      await expect(service.remove('user-1', 'other-dress')).resolves.toBeUndefined();
      expect(await service.ids('user-1')).toHaveLength(2);
      expect(await service.ids('user-2')).toEqual(['other-dress']);
    });
  });
});
