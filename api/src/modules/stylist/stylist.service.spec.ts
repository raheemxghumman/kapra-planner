import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { Occasion } from '../catalogue/catalogue.enums.js';
import type { ProductsService } from '../catalogue/products.service.js';
import type { ProfilesService } from '../profiles/profiles.service.js';
import type { RuleStylistService } from './agent/rule-stylist.service.js';
import type { StylistAgentService } from './agent/stylist-agent.service.js';
import { OutfitSuggestion } from './entities/outfit-suggestion.entity.js';
import type { Outfit } from './entities/outfit.entity.js';
import { StylistRequest } from './entities/stylist-request.entity.js';
import type { SuggestionFeedback } from './entities/suggestion-feedback.entity.js';
import { StylistService } from './stylist.service.js';

const edit = { occasion: Occasion.Wedding, budget: 20_000 };
const look = { title: 'Look', reason: 'Nice', total: 9_000, items: [] };

describe('StylistService.updateRequest', () => {
  let agent: { run: ReturnType<typeof vi.fn> };
  let requests: { existsBy: ReturnType<typeof vi.fn>; findOne: ReturnType<typeof vi.fn> };
  let manager: Record<'update' | 'save' | 'create', ReturnType<typeof vi.fn>>;
  let service: StylistService;

  beforeEach(() => {
    agent = { run: vi.fn().mockResolvedValue([look, look]) };
    requests = {
      existsBy: vi.fn().mockResolvedValue(true),
      findOne: vi.fn().mockResolvedValue({ id: 'request-1' }),
    };
    manager = { update: vi.fn(), save: vi.fn(), create: vi.fn((_entity, value) => value) };
    service = new StylistService(
      agent as unknown as StylistAgentService,
      { run: vi.fn().mockResolvedValue([]) } as unknown as RuleStylistService,
      {
        getStyleProfile: vi.fn().mockResolvedValue({
          gender: 'women',
          styles: [],
          favouriteColours: [],
          avoidColours: [],
          sizes: {},
        }),
      } as unknown as ProfilesService,
      {} as ProductsService,
      requests as unknown as Repository<StylistRequest>,
      {} as Repository<OutfitSuggestion>,
      {} as Repository<SuggestionFeedback>,
      {} as Repository<Outfit>,
      {
        query: vi.fn().mockResolvedValue([]),
        transaction: vi.fn(async (work: (m: typeof manager) => Promise<void>) => work(manager)),
      } as unknown as DataSource,
    );
  });

  it('replaces the old looks and saves the new wishes', async () => {
    await service.updateRequest('user-1', 'request-1', edit);
    expect(manager.update).toHaveBeenCalledWith(
      OutfitSuggestion,
      expect.objectContaining({ requestId: 'request-1' }),
      { replacedAt: expect.any(Date) },
    );
    expect(manager.save).toHaveBeenCalledTimes(2);
    expect(manager.update).toHaveBeenCalledWith(
      StylistRequest,
      'request-1',
      expect.objectContaining({ occasion: Occasion.Wedding, budget: 20_000, engine: 'ai' }),
    );
  });

  it("answers 404 for another customer's request, without asking the AI", async () => {
    requests.existsBy.mockResolvedValue(false);
    const update = service.updateRequest('other-user', 'request-1', edit);
    await expect(update).rejects.toThrow(NotFoundException);
    expect(agent.run).not.toHaveBeenCalled();
  });

  it('keeps the old looks when nothing fits the new budget', async () => {
    agent.run.mockResolvedValue([]);
    const update = service.updateRequest('user-1', 'request-1', edit);
    await expect(update).rejects.toThrow(UnprocessableEntityException);
    expect(manager.update).not.toHaveBeenCalled();
  });
});
