import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { REDIS_CLIENT, type RedisClient } from '../../integrations/redis/redis.types.js';

/** Bit array in Redis, and a flag set only after every existing email was loaded into it. */
export const EMAIL_FILTER_KEY = 'bloom:users:email';
export const EMAIL_FILTER_READY_KEY = 'bloom:users:email:ready';

/** Sized for 100,000 accounts with a 1% false positive rate. */
export const EXPECTED_EMAILS = 100_000;
export const FALSE_POSITIVE_RATE = 0.01;

/**
 * Standard Bloom filter sizes for n items and false positive rate p:
 * m = -n * ln(p) / (ln 2)^2 bits and k = (m / n) * ln 2 hash functions.
 * For n = 100,000 and p = 1%: m = 958,506 bits (about 117 KB) and k = 7.
 */
export function bloomSize(n: number, p: number): { bits: number; hashes: number } {
  const bits = Math.ceil((-n * Math.log(p)) / Math.LN2 ** 2);
  return { bits, hashes: Math.max(1, Math.round((bits / n) * Math.LN2)) };
}

/** FNV-1a, 32 bit. */
function fnv1a(bytes: Uint8Array): number {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
  return hash >>> 0;
}

/** djb2 (hash * 33 + byte), 32 bit. A second, unrelated hash for double hashing. */
function djb2(bytes: Uint8Array): number {
  let hash = 5381;
  for (const byte of bytes) hash = (Math.imul(hash, 33) + byte) | 0;
  return hash >>> 0;
}

/**
 * The k bit positions of a value. Double hashing (Kirsch and Mitzenmacher): position i is
 * (h1 + i * h2) mod m, which behaves like k independent hash functions but needs only two.
 * h2 is made odd so it never repeats the same position. '>>> 0' keeps it positive: '|' gives a
 * signed number, and Redis refuses negative bit positions.
 */
export function bitPositions(value: string, bits: number, hashes: number): number[] {
  const bytes = new TextEncoder().encode(value);
  const h1 = fnv1a(bytes);
  const h2 = (djb2(bytes) | 1) >>> 0;
  return Array.from({ length: hashes }, (_, i) => (h1 + i * h2) % bits);
}

/**
 * Remembers every registered email so sign-up can skip the database lookup for new emails.
 * Answers false ("definitely not registered"), true ("maybe registered", check PostgreSQL)
 * or null ("unknown": no Redis, Redis down, or the filter is not loaded yet).
 */
@Injectable()
export class EmailBloomFilter {
  private readonly logger = new Logger(EmailBloomFilter.name);
  private readonly size = bloomSize(EXPECTED_EMAILS, FALSE_POSITIVE_RATE);

  constructor(@Optional() @Inject(REDIS_CLIENT) private readonly redis: RedisClient | null) {}

  private positions(email: string): number[] {
    return bitPositions(email.toLowerCase(), this.size.bits, this.size.hashes);
  }

  async mightContain(email: string): Promise<boolean | null> {
    if (!this.redis) return null;
    try {
      if ((await this.redis.get(EMAIL_FILTER_READY_KEY)) !== '1') return null;
      const bits = await this.redis.getBits(EMAIL_FILTER_KEY, this.positions(email));
      return bits.every((bit) => bit === 1);
    } catch (error) {
      this.logger.warn(`Bloom filter skipped: ${(error as Error).message}`);
      return null;
    }
  }

  /** Never fails: a missed email is still caught by the unique index in PostgreSQL. */
  async add(email: string): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.setBits(EMAIL_FILTER_KEY, this.positions(email));
    } catch (error) {
      this.logger.warn(`Could not add an email to the Bloom filter: ${(error as Error).message}`);
    }
  }

  /** False when REDIS_URL is empty: nothing to load, sign-up always asks PostgreSQL. */
  get enabled(): boolean {
    return this.redis !== null;
  }

  isLoaded(): Promise<boolean> {
    if (!this.redis) return Promise.resolve(false);
    return this.redis.get(EMAIL_FILTER_READY_KEY).then((ready) => ready === '1');
  }

  /**
   * Adds every existing email, one page at a time, then marks the filter ready. Until then
   * mightContain answers null, so sign-up keeps asking PostgreSQL.
   */
  async load(pages: AsyncIterable<string[]>): Promise<number> {
    if (!this.redis) return 0;
    let count = 0;
    for await (const emails of pages) {
      await this.redis.setBits(
        EMAIL_FILTER_KEY,
        emails.flatMap((email) => this.positions(email)),
      );
      count += emails.length;
    }
    await this.redis.set(EMAIL_FILTER_READY_KEY, '1');
    return count;
  }
}
