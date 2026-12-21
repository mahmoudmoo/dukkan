/**
 * Where cached catalog answers live. Each cache is one Redis hash: the hash's key names the cache,
 * each field is one answer (for example one page of products), and the TTL is set on the whole
 * hash. So one `DEL` empties the cache at once, and nothing needs to list keys.
 */
export abstract class CacheStore {
  /** For logs: `upstash`, `memory` or `off`. */
  abstract readonly kind: string;

  /** The stored value, or null when the field or the whole hash is missing or expired. */
  abstract getField(key: string, field: string): Promise<string | null>;

  /**
   * Stores one field. The TTL is set only when the hash has none yet (Redis `EXPIRE … NX`), so
   * the whole hash expires at most `ttlSeconds` after its first write since it was last emptied.
   */
  abstract setField(key: string, field: string, value: string, ttlSeconds: number): Promise<void>;

  /** Drops the whole hash. */
  abstract delete(key: string): Promise<void>;
}

/** No cache: every read misses and writes go nowhere. Used when Upstash is not configured. */
export class NoCacheStore extends CacheStore {
  readonly kind = 'off';

  getField(): Promise<string | null> {
    return Promise.resolve(null);
  }

  setField(): Promise<void> {
    return Promise.resolve();
  }

  delete(): Promise<void> {
    return Promise.resolve();
  }
}

interface MemoryHash {
  fields: Map<string, string>;
  expiresAt: number | undefined;
}

/**
 * An in-process Redis stand-in for tests and local development: hashes with a whole-hash TTL,
 * the way the Upstash store behaves. Not for production, where each serverless instance would
 * keep its own copy and miss the others' invalidations.
 */
export class MemoryCacheStore extends CacheStore {
  readonly kind = 'memory';
  private readonly hashes = new Map<string, MemoryHash>();

  constructor(private readonly now: () => number = Date.now) {
    super();
  }

  getField(key: string, field: string): Promise<string | null> {
    return Promise.resolve(this.live(key)?.fields.get(field) ?? null);
  }

  setField(key: string, field: string, value: string, ttlSeconds: number): Promise<void> {
    const hash = this.live(key) ?? { fields: new Map<string, string>(), expiresAt: undefined };
    hash.fields.set(field, value);
    hash.expiresAt ??= this.now() + ttlSeconds * 1000;
    this.hashes.set(key, hash);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.hashes.delete(key);
    return Promise.resolve();
  }

  private live(key: string): MemoryHash | undefined {
    const hash = this.hashes.get(key);
    if (hash?.expiresAt !== undefined && hash.expiresAt <= this.now()) {
      this.hashes.delete(key);
      return undefined;
    }
    return hash;
  }
}
