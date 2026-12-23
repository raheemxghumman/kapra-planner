import { Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { RedisClient } from './redis.types.js';

/** RedisClient on top of ioredis. Built only when REDIS_URL is set. */
export class IoRedisClient implements RedisClient {
  private readonly logger = new Logger('Redis');

  constructor(private readonly redis: Redis) {
    // Without a listener, a lost connection would crash the process with an unhandled error.
    redis.on('error', (error: Error) => this.logger.warn(`Redis unavailable: ${error.message}`));
  }

  static connect(url: string): IoRedisClient {
    return new IoRedisClient(
      new Redis(url, {
        // Fail at once while disconnected, so callers fall back to PostgreSQL instead of waiting.
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        lazyConnect: false,
      }),
    );
  }

  async getBits(key: string, offsets: number[]): Promise<number[]> {
    const pipeline = this.redis.pipeline();
    for (const offset of offsets) pipeline.getbit(key, offset);
    const results = (await pipeline.exec()) ?? [];
    return results.map(([error, bit]) => {
      if (error) throw error;
      return Number(bit);
    });
  }

  async setBits(key: string, offsets: number[]): Promise<void> {
    const pipeline = this.redis.pipeline();
    for (const offset of offsets) pipeline.setbit(key, offset, 1);
    const results = (await pipeline.exec()) ?? [];
    const failed = results.find(([error]) => error);
    if (failed) throw failed[0];
  }

  get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) await this.redis.set(key, value, 'EX', ttlSeconds);
    else await this.redis.set(key, value);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async quit(): Promise<void> {
    await this.redis.quit();
  }
}
