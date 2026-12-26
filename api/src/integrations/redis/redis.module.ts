import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from './cache.service.js';
import { IoRedisClient } from './ioredis.client.js';
import { REDIS_CLIENT } from './redis.types.js';

/**
 * Binds REDIS_CLIENT to a client for REDIS_URL, or to null when it is empty. Global so the
 * Bloom filter (KAP-75) and the cache (KAP-74) can inject it.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.get<string>('REDIS_URL');
        return url ? IoRedisClient.connect(url) : null;
      },
    },
    CacheService,
  ],
  exports: [REDIS_CLIENT, CacheService],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: IoRedisClient | null) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client?.quit().catch(() => undefined);
  }
}
