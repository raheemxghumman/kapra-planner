import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { REDIS_CLIENT, type RedisClient } from './redis.types.js';

/**
 * Cache-aside on Redis: read from Redis first; on a miss run the query and store the answer
 * with an expiry. Redis is never required: when it is off or down, the query simply runs.
 *
 * Keys belong to a group (e.g. "catalogue") that has a version number. Changing the version
 * makes every old key unreachable at once, and Redis deletes them when they expire.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Optional() @Inject(REDIS_CLIENT) private readonly redis: RedisClient | null) {}

  async remember<T>(
    group: string,
    key: string,
    ttlSeconds: number,
    load: () => Promise<T>,
  ): Promise<T> {
    if (!this.redis) return load();

    let fullKey: string;
    try {
      const version = (await this.redis.get(versionKey(group))) ?? '0';
      fullKey = `cache:${group}:v${version}:${key}`;
      const saved = await this.redis.get(fullKey);
      if (saved !== null) return JSON.parse(saved) as T;
    } catch (error) {
      this.logger.warn(`Cache read skipped: ${(error as Error).message}`);
      return load();
    }

    const value = await load();
    try {
      await this.redis.set(fullKey, JSON.stringify(value), ttlSeconds);
    } catch (error) {
      this.logger.warn(`Cache write skipped: ${(error as Error).message}`);
    }
    return value;
  }

  /** Forgets everything saved in a group. Never fails: old answers expire on their own. */
  async invalidate(group: string): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(versionKey(group), String(Date.now()));
    } catch (error) {
      this.logger.warn(`Cache not cleared: ${(error as Error).message}`);
    }
  }
}

const versionKey = (group: string) => `cache:${group}:version`;
