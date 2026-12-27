import { describe, expect, it, vi } from 'vitest';
import type { ChatRequest, LlmClient } from '../../../integrations/llm/llm.types.js';
import { Gender, Occasion, ProductCategory, WearStyle } from '../../catalogue/catalogue.enums.js';
import type { ProductsService, StockedProduct } from '../../catalogue/products.service.js';
import { StylistAgentService } from './stylist-agent.service.js';
import type { StylistContext } from './stylist.types.js';

const suit = (id: string) =>
  ({
    id,
    title: `Suit ${id}`,
    brand: { name: 'Limelight' },
    category: ProductCategory.Suit,
    colours: ['maroon'],
    occasions: [Occasion.Wedding],
    fabric: 'lawn',
    price: 9_000,
    stock: [{ variantId: `${id}-m`, size: 'M' }],
  }) as unknown as StockedProduct;

const context: StylistContext = {
  occasion: Occasion.Wedding,
  budget: 15_000,
  gender: Gender.Women,
  styles: [WearStyle.Eastern],
  colours: [],
  avoidColours: [],
  sizes: {},
  excludeIds: [],
};

const call = (name: string, args: unknown) => ({
  role: 'assistant' as const,
  content: null,
  tool_calls: [
    { id: 'c1', type: 'function' as const, function: { name, arguments: JSON.stringify(args) } },
  ],
});
const outfit = (id: string) => ({
  title: id,
  reason: 'r',
  items: [{ productId: id, reason: 'r' }],
});

describe('StylistAgentService', () => {
  const products = {
    searchForStylist: vi.fn(() => Promise.resolve([suit('a'), suit('b')])),
  } as unknown as ProductsService;

  it('stops a model that only searches and makes it submit', async () => {
    const requests: ChatRequest[] = [];
    const llm: LlmClient = {
      chat: (request) => {
        requests.push(request);
        return Promise.resolve(
          request.mustCall
            ? call('submitOutfits', { outfits: [outfit('a'), outfit('b')] })
            : call('searchProducts', { categories: ['suit'], maxPrice: 10_000 }),
        );
      },
    };

    const looks = await new StylistAgentService(llm, products).run(context);

    expect(looks.map((look) => look.total)).toEqual([9_000, 9_000]);
    expect(requests.map((request) => request.mustCall)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      'submitOutfits',
    ]);
  });

  it('refuses products that no search returned', async () => {
    const llm: LlmClient = {
      chat: () => Promise.resolve(call('submitOutfits', { outfits: [outfit('invented')] })),
    };

    await expect(new StylistAgentService(llm, products).run(context)).rejects.toThrow(
      'not returned by searchProducts',
    );
  });
});
