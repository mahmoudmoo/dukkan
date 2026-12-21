import { Global, Logger, Module, type Provider } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { CacheStore, NoCacheStore } from './cache-store';
import { CatalogCache } from './catalog-cache';
import { UpstashCacheStore } from './upstash-cache.store';

/** What picks the cache store: the validated env values. */
export interface CacheConfig {
  NODE_ENV: 'development' | 'test' | 'production';
  UPSTASH_REDIS_REST_URL?: string | undefined;
  UPSTASH_REDIS_REST_TOKEN?: string | undefined;
}

/**
 * Upstash when both settings are present, whatever the environment. Without them there is no
 * cache and every read goes to the database, as before. Tests that exercise the cache pass a
 * `MemoryCacheStore` themselves, so other tests never read an answer cached by an earlier one.
 */
export function createCacheStore(config: CacheConfig): CacheStore {
  if (
    config.UPSTASH_REDIS_REST_URL !== undefined &&
    config.UPSTASH_REDIS_REST_TOKEN !== undefined
  ) {
    return UpstashCacheStore.connect(
      config.UPSTASH_REDIS_REST_URL,
      config.UPSTASH_REDIS_REST_TOKEN,
    );
  }
  if (config.NODE_ENV === 'production') {
    new Logger('CacheModule').warn('Upstash is not configured; the catalog runs without a cache');
  }
  return new NoCacheStore();
}

const cacheStoreProvider: Provider = {
  provide: CacheStore,
  inject: [AppConfigService],
  useFactory: (config: AppConfigService) =>
    createCacheStore({
      NODE_ENV: config.get('NODE_ENV'),
      UPSTASH_REDIS_REST_URL: config.get('UPSTASH_REDIS_REST_URL'),
      UPSTASH_REDIS_REST_TOKEN: config.get('UPSTASH_REDIS_REST_TOKEN'),
    }),
};

/** Global, so every module that changes what the catalog shows can invalidate it. */
@Global()
@Module({ providers: [cacheStoreProvider, CatalogCache], exports: [CatalogCache] })
export class CacheModule {}
