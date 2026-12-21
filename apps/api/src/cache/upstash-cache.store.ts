import { Redis } from '@upstash/redis';

import { CacheStore } from './cache-store';

/**
 * How long one Redis call may take before the catalog gives up on the cache and reads the
 * database instead. Upstash in the API's region answers in a few milliseconds.
 */
export const UPSTASH_TIMEOUT_MS = 800;

/** The few Redis commands the cache uses, so tests can stand in for the client. */
export interface RedisLike {
  hget(key: string, field: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
  pipeline(): {
    hset(key: string, values: Record<string, string>): unknown;
    expire(key: string, seconds: number, option: 'NX'): unknown;
    exec(): Promise<unknown>;
  };
}

/**
 * Redis at Upstash over its REST API: plain HTTPS calls, which suit serverless functions that
 * start and stop all the time better than a long-lived TCP connection would. No retries and a
 * short timeout, because a slow cache must never make the catalog slower than the database.
 */
export class UpstashCacheStore extends CacheStore {
  readonly kind = 'upstash';

  constructor(private readonly redis: RedisLike) {
    super();
  }

  static connect(url: string, token: string): UpstashCacheStore {
    const redis = new Redis({
      url,
      token,
      // We store JSON strings ourselves and parse them ourselves.
      automaticDeserialization: false,
      retry: { retries: 0 },
      // Called for every request, so each call gets its own deadline.
      signal: () => AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
      enableTelemetry: false,
    });
    return new UpstashCacheStore(redis);
  }

  async getField(key: string, field: string): Promise<string | null> {
    const value = await this.redis.hget(key, field);
    return typeof value === 'string' ? value : null;
  }

  async setField(key: string, field: string, value: string, ttlSeconds: number): Promise<void> {
    // One HTTP request for both commands.
    const pipeline = this.redis.pipeline();
    pipeline.hset(key, { [field]: value });
    pipeline.expire(key, ttlSeconds, 'NX');
    await pipeline.exec();
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }
}
