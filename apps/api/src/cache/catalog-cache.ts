import { Injectable, Logger } from '@nestjs/common';

import { CacheStore } from './cache-store';

/**
 * Bump when the shape of a cached catalog answer changes, so a deploy never serves answers
 * cached by the previous version.
 */
export const CATALOG_CACHE_VERSION = 1;
export const CATALOG_CACHE_KEY = `dukkan:catalog:v${CATALOG_CACHE_VERSION}`;
/** The whole catalog cache is rebuilt at least this often, even if nothing invalidates it. */
export const CATALOG_CACHE_TTL_SECONDS = 300;

/**
 * Cache-aside for the public catalog: read the answer from Redis; on a miss, load it from the
 * database and store it for next time. Anything that changes what the storefront shows (a product
 * saved, stock taken or put back, the demo reset) calls `invalidate()`.
 *
 * The cache can only make the catalog faster, never break it: a Redis error or timeout is logged
 * and the answer comes from the database, and a failed invalidation is covered by the TTL.
 */
@Injectable()
export class CatalogCache {
  private readonly logger = new Logger(CatalogCache.name);

  constructor(private readonly store: CacheStore) {}

  /** `field` names the answer, like `categories` or `product:yoga-mat`; it must be stable. */
  async remember<T>(field: string, load: () => Promise<T>): Promise<T> {
    const cached = await this.read(field);
    if (cached !== undefined) {
      this.logger.debug({ field, cache: 'hit' }, 'Catalog cache hit');
      return cached as T;
    }
    const value = await load();
    this.logger.debug({ field, cache: 'miss' }, 'Catalog cache miss');
    await this.write(field, value);
    return value;
  }

  /** Empties the catalog cache, so the next read of every answer comes from the database. */
  async invalidate(): Promise<void> {
    try {
      await this.store.delete(CATALOG_CACHE_KEY);
    } catch (error) {
      this.logger.warn(
        { err: error, cacheStore: this.store.kind },
        `Catalog cache not cleared; it expires within ${CATALOG_CACHE_TTL_SECONDS}s`,
      );
    }
  }

  private async read(field: string): Promise<unknown> {
    try {
      const raw = await this.store.getField(CATALOG_CACHE_KEY, field);
      return raw === null ? undefined : (JSON.parse(raw) as unknown);
    } catch (error) {
      this.logger.warn(
        { err: error, cacheStore: this.store.kind, field },
        'Catalog cache read failed',
      );
      return undefined;
    }
  }

  private async write(field: string, value: unknown): Promise<void> {
    try {
      await this.store.setField(
        CATALOG_CACHE_KEY,
        field,
        JSON.stringify(value),
        CATALOG_CACHE_TTL_SECONDS,
      );
    } catch (error) {
      this.logger.warn(
        { err: error, cacheStore: this.store.kind, field },
        'Catalog cache write failed',
      );
    }
  }
}
