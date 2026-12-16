import { Injectable } from '@nestjs/common';

/**
 * Keeps a product's search embedding in step with its text. The catalog calls it after every
 * create and update (the product is already saved with `embeddingStatus = PENDING`); the search
 * issue (DUK-14) provides the real implementation, so the catalog never has to change for it.
 */
export interface ProductIndexer {
  /** Must not throw for indexing failures: the product stays PENDING/FAILED and is retried. */
  productChanged(productId: string): Promise<void>;
}

/** Injection token of the `ProductIndexer`. */
export const PRODUCT_INDEXER = Symbol('PRODUCT_INDEXER');

/** Until search exists there is nothing to index; products simply stay PENDING. */
@Injectable()
export class NoopProductIndexer implements ProductIndexer {
  productChanged(): Promise<void> {
    return Promise.resolve();
  }
}
