import type { RedisClient } from '../../integrations/redis/redis.types.js';
import {
  bitPositions,
  bloomSize,
  EMAIL_FILTER_READY_KEY,
  EmailBloomFilter,
} from './email-bloom-filter.js';

/** Redis in memory: one Set of 1-bits per key, plus plain strings. */
function fakeRedis() {
  const bits = new Map<string, Set<number>>();
  const strings = new Map<string, string>();
  // The real Redis refuses negative or fractional offsets, so the fake one does too.
  const checkOffsets = (offsets: number[]) => {
    if (!offsets.every((offset) => Number.isInteger(offset) && offset >= 0)) {
      throw new Error('ERR bit offset is not an integer or out of range');
    }
  };
  const client = {
    getBits: vi.fn(async (key: string, offsets: number[]) => {
      checkOffsets(offsets);
      return offsets.map((offset) => (bits.get(key)?.has(offset) ? 1 : 0));
    }),
    setBits: vi.fn(async (key: string, offsets: number[]) => {
      checkOffsets(offsets);
      const set = bits.get(key) ?? new Set<number>();
      offsets.forEach((offset) => set.add(offset));
      bits.set(key, set);
    }),
    get: vi.fn(async (key: string) => strings.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      strings.set(key, value);
    }),
    del: vi.fn(),
  };
  return client satisfies RedisClient;
}

async function* pages(...lists: string[][]) {
  for (const list of lists) yield list;
}

describe('bloomSize', () => {
  it('gives 958,506 bits and 7 hashes for 100,000 emails at 1%', () => {
    expect(bloomSize(100_000, 0.01)).toEqual({ bits: 958_506, hashes: 7 });
  });
});

describe('bitPositions', () => {
  it('gives the same k positions inside the bit array every time', () => {
    const first = bitPositions('ayesha@example.com', 1000, 7);
    expect(first).toHaveLength(7);
    expect(first.every((p) => Number.isInteger(p) && p >= 0 && p < 1000)).toBe(true);
    expect(bitPositions('ayesha@example.com', 1000, 7)).toEqual(first);
  });

  it('never leaves the bit array, whatever the email hashes to', () => {
    for (let i = 0; i < 5000; i++) {
      const positions = bitPositions(`user${i}@example.com`, 958_506, 7);
      expect(positions.every((p) => Number.isInteger(p) && p >= 0 && p < 958_506)).toBe(true);
    }
  });

  it('gives different positions for different emails', () => {
    expect(bitPositions('a@example.com', 958_506, 7)).not.toEqual(
      bitPositions('b@example.com', 958_506, 7),
    );
  });

  it('keeps the measured false positive rate close to the 1% target', () => {
    const { bits, hashes } = bloomSize(2000, 0.01);
    const stored = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      bitPositions(`user${i}@example.com`, bits, hashes).forEach((p) => stored.add(p));
    }
    let falsePositives = 0;
    for (let i = 0; i < 20_000; i++) {
      const positions = bitPositions(`stranger${i}@mail.pk`, bits, hashes);
      if (positions.every((p) => stored.has(p))) falsePositives++;
    }
    expect(falsePositives / 20_000).toBeLessThan(0.02);
  });
});

describe('EmailBloomFilter', () => {
  let redis: ReturnType<typeof fakeRedis>;
  let filter: EmailBloomFilter;

  beforeEach(async () => {
    redis = fakeRedis();
    filter = new EmailBloomFilter(redis);
    await filter.load(pages(['ali@example.com', 'sara@example.com'], ['zain@example.com']));
  });

  it('marks itself ready only after loading every page', async () => {
    expect(redis.set).toHaveBeenCalledWith(EMAIL_FILTER_READY_KEY, '1');
    await expect(filter.isLoaded()).resolves.toBe(true);
  });

  it('says "maybe" for every loaded email, whatever its letter case', async () => {
    await expect(filter.mightContain('zain@example.com')).resolves.toBe(true);
    await expect(filter.mightContain('ALI@example.com')).resolves.toBe(true);
  });

  it('says "definitely not" for an email it has never seen', async () => {
    await expect(filter.mightContain('new.customer@example.com')).resolves.toBe(false);
  });

  it('remembers emails added after loading', async () => {
    await filter.add('hina@example.com');
    await expect(filter.mightContain('hina@example.com')).resolves.toBe(true);
  });

  it('answers "unknown" before it is loaded', async () => {
    filter = new EmailBloomFilter(fakeRedis());
    await expect(filter.mightContain('ali@example.com')).resolves.toBeNull();
  });

  it('answers "unknown" without Redis and does nothing when adding', async () => {
    filter = new EmailBloomFilter(null);
    await expect(filter.mightContain('ali@example.com')).resolves.toBeNull();
    await expect(filter.add('ali@example.com')).resolves.toBeUndefined();
    await expect(filter.load(pages(['ali@example.com']))).resolves.toBe(0);
  });

  it('answers "unknown" and never throws when Redis is down', async () => {
    redis.get.mockRejectedValue(new Error('Connection is closed'));
    redis.setBits.mockRejectedValue(new Error('Connection is closed'));
    await expect(filter.mightContain('ali@example.com')).resolves.toBeNull();
    await expect(filter.add('hina@example.com')).resolves.toBeUndefined();
  });
});
