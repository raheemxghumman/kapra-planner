import { CacheService } from './cache.service.js';
import type { RedisClient } from './redis.types.js';

/** A tiny in-memory stand-in for Redis. */
function fakeRedis() {
  const data = new Map<string, string>();
  const ttls = new Map<string, number | undefined>();
  const client = {
    get: vi.fn(async (key: string) => data.get(key) ?? null),
    set: vi.fn(async (key: string, value: string, ttl?: number) => {
      data.set(key, value);
      ttls.set(key, ttl);
    }),
    del: vi.fn(),
    getBits: vi.fn(),
    setBits: vi.fn(),
  };
  return { client: client as unknown as RedisClient, mocks: client, ttls };
}

describe('CacheService', () => {
  it('runs the query once, then answers from Redis', async () => {
    const { client, ttls } = fakeRedis();
    const cache = new CacheService(client);
    const load = vi.fn(async () => ({ total: 3 }));

    await expect(cache.remember('catalogue', 'facets', 60, load)).resolves.toEqual({ total: 3 });
    await expect(cache.remember('catalogue', 'facets', 60, load)).resolves.toEqual({ total: 3 });

    expect(load).toHaveBeenCalledTimes(1);
    expect(ttls.get('cache:catalogue:v0:facets')).toBe(60);
  });

  it('keeps different keys apart', async () => {
    const cache = new CacheService(fakeRedis().client);
    await cache.remember('catalogue', 'a', 60, async () => 1);
    await expect(cache.remember('catalogue', 'b', 60, async () => 2)).resolves.toBe(2);
  });

  it('runs the query again after the group is invalidated', async () => {
    const cache = new CacheService(fakeRedis().client);
    await cache.remember('catalogue', 'facets', 60, async () => 'old');
    await cache.invalidate('catalogue');
    await expect(cache.remember('catalogue', 'facets', 60, async () => 'new')).resolves.toBe('new');
  });

  it('works without Redis', async () => {
    const cache = new CacheService(null);
    const load = vi.fn(async () => 'fresh');
    await cache.remember('catalogue', 'facets', 60, load);
    await cache.remember('catalogue', 'facets', 60, load);
    await cache.invalidate('catalogue');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('falls back to the query when Redis is down', async () => {
    const { client, mocks } = fakeRedis();
    mocks.get.mockRejectedValue(new Error('down'));
    mocks.set.mockRejectedValue(new Error('down'));
    const cache = new CacheService(client);
    await expect(cache.remember('catalogue', 'facets', 60, async () => 'db')).resolves.toBe('db');
    await expect(cache.invalidate('catalogue')).resolves.toBeUndefined();
  });

  it('still answers when only saving fails', async () => {
    const { client, mocks } = fakeRedis();
    mocks.set.mockRejectedValue(new Error('read only'));
    const cache = new CacheService(client);
    await expect(cache.remember('catalogue', 'facets', 60, async () => 'db')).resolves.toBe('db');
  });

  it('passes on a database error instead of caching it', async () => {
    const { client, mocks } = fakeRedis();
    const cache = new CacheService(client);
    const failing = cache.remember('catalogue', 'facets', 60, () => Promise.reject(new Error('db')));
    await expect(failing).rejects.toThrow('db');
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
