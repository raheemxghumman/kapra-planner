export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

/**
 * The few Redis commands the app needs. Bound to null when REDIS_URL is empty, so every caller
 * must work without Redis. Commands reject quickly when Redis is down instead of waiting.
 */
export interface RedisClient {
  /** GETBIT for each offset, in one round trip. */
  getBits(key: string, offsets: number[]): Promise<number[]>;
  /** SETBIT to 1 for each offset, in one round trip. */
  setBits(key: string, offsets: number[]): Promise<void>;
  get(key: string): Promise<string | null>;
  /** SET, with an expiry in seconds when given (for caching, KAP-74). */
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
}
