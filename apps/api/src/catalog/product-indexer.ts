/**
 * Keeps a product's search embedding in step with its text. The catalog calls it after every
 * create and update (the product is already saved with `embeddingStatus = PENDING`); the AI
 * module provides the implementation (`EmbeddingProductIndexer`), so the catalog never depends
 * on how vectors are made.
 */
export interface ProductIndexer {
  /**
   * Schedules indexing and returns without waiting for it. Must not throw for indexing
   * failures: the product stays PENDING/FAILED and is retried.
   */
  productChanged(productId: string): Promise<void>;
  /** Schedules every PENDING or FAILED product; resolves with how many were scheduled. */
  reindexStale(): Promise<number>;
}

/** Injection token of the `ProductIndexer`. */
export const PRODUCT_INDEXER = Symbol('PRODUCT_INDEXER');
