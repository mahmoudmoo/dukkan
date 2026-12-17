import type { Clock } from '../common/time/clock';

/** At most this many query vectors are kept (768 numbers each, about 3 MB in all). */
export const QUERY_CACHE_MAX_ENTRIES = 500;
/** A cached query vector is reused for 10 minutes. */
export const QUERY_CACHE_TTL_MS = 10 * 60_000;

interface Entry {
  vector: number[];
  expiresAt: number;
}

/**
 * In-memory LRU of query embeddings, keyed by the folded query. Popular searches ("حاجة للجيم",
 * the home page's examples) then cost one Gemini call per 10 minutes per server instance
 * instead of one per keystroke-and-enter. Per instance only: a cold serverless instance starts
 * empty, which is fine for a cache.
 */
export class QueryVectorCache {
  // A Map iterates in insertion order, so its first key is always the least recently used.
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly clock: Clock,
    private readonly maxEntries = QUERY_CACHE_MAX_ENTRIES,
    private readonly ttlMs = QUERY_CACHE_TTL_MS,
  ) {}

  get size(): number {
    return this.entries.size;
  }

  /** The cached vector, or `undefined` when missing or expired. A hit becomes the most recent. */
  get(key: string): number[] | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    this.entries.delete(key);
    if (entry.expiresAt <= this.clock.now().getTime()) {
      return undefined;
    }
    this.entries.set(key, entry);
    return entry.vector;
  }

  clear(): void {
    this.entries.clear();
  }

  set(key: string, vector: number[]): void {
    this.entries.delete(key);
    this.entries.set(key, { vector, expiresAt: this.clock.now().getTime() + this.ttlMs });
    // Deleting the key being visited is safe while iterating a Map.
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= this.maxEntries) {
        break;
      }
      this.entries.delete(oldest);
    }
  }
}
