import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';

import { type ProductIndexer } from '../catalog/product-indexer';
import { Clock } from '../common/time/clock';
import { type BackfillReport, runEmbeddingBackfill } from './embedding-backfill';
import { EmbeddingError, EmbeddingProvider } from './embedding-provider';
import { IndexingQueue } from './indexing-queue';
import { buildProductDocument, documentHash } from './product-document';
import { ProductEmbeddingRepository } from './product-embedding.repository';

/** At most this many products are scheduled by one reindex (a page of the admin list × 5). */
export const REINDEX_BATCH_LIMIT = 500;
/** Products embedded at the same time by one API instance. */
export const INDEXING_CONCURRENCY = 2;

/** What happened to one product. */
export type IndexOutcome =
  /** A new vector was stored. */
  | 'indexed'
  /** The text had not changed since the stored vector was made: no embedding call. */
  | 'unchanged'
  /** The embedding call failed; the product is FAILED. */
  | 'failed'
  /** The product was edited (or deleted) while it was being indexed; the newer job wins. */
  | 'superseded';

/**
 * Makes products findable by meaning. After a save the catalog calls `productChanged`; the work
 * runs after the response, in an in-process queue (2 at a time), kept alive on Vercel with
 * `waitUntil` (a no-op elsewhere). For each product: build the bilingual document text, skip the
 * call when its hash matches the stored vector, otherwise embed it, store the 768-dimension
 * vector and mark it INDEXED, or FAILED when the provider fails. Failures are logged by error
 * code only, never with the key or the provider's answer.
 */
@Injectable()
export class EmbeddingProductIndexer implements ProductIndexer, OnApplicationShutdown {
  private readonly logger = new Logger(EmbeddingProductIndexer.name);
  private readonly queue = new IndexingQueue((id) => this.indexProduct(id), INDEXING_CONCURRENCY);

  constructor(
    private readonly products: ProductEmbeddingRepository,
    private readonly provider: EmbeddingProvider,
    private readonly clock: Clock,
  ) {}

  productChanged(productId: string): Promise<void> {
    this.schedule([productId]);
    return Promise.resolve();
  }

  async reindexStale(): Promise<number> {
    const ids = await this.products.listStaleIds(REINDEX_BATCH_LIMIT);
    this.schedule(ids);
    return ids.length;
  }

  /**
   * Embeds up to `limit` PENDING or FAILED products now, one at a time, and reports the outcomes
   * (the daily cron). Unlike `reindexStale` it waits, so the caller can log real counts.
   */
  retryStale(limit: number): Promise<BackfillReport> {
    return runEmbeddingBackfill(
      {
        listStaleIds: (max) => this.products.listStaleIds(max),
        indexProduct: (id) => this.indexProduct(id),
      },
      limit,
    );
  }

  /** Resolves when every scheduled product has been handled (tests, shutdown). */
  onIdle(): Promise<void> {
    return this.queue.onIdle();
  }

  /** Lets queued jobs finish before the database pool closes. */
  async onApplicationShutdown(): Promise<void> {
    await this.queue.onIdle();
  }

  /** Indexes one product now. Never throws: every failure ends as an outcome. */
  async indexProduct(productId: string): Promise<IndexOutcome> {
    try {
      return await this.index(productId);
    } catch (error) {
      // The database itself failed (not the provider): the product stays PENDING for a retry.
      this.logger.error({ productId, err: error }, 'Product indexing failed');
      return 'failed';
    }
  }

  private schedule(ids: readonly string[]): void {
    if (ids.length === 0) {
      return;
    }
    for (const id of ids) {
      this.queue.enqueue(id);
    }
    waitUntil(this.queue.onIdle());
  }

  private async index(productId: string): Promise<IndexOutcome> {
    const product = await this.products.findForIndexing(productId);
    if (!product) {
      return 'superseded';
    }
    const text = buildProductDocument(product);
    const textHash = documentHash(this.provider.model, text);
    if (product.hasEmbedding && product.embeddingTextHash === textHash) {
      return (await this.products.markUnchanged(product)) ? 'unchanged' : 'superseded';
    }

    let vector: number[];
    try {
      const [first] = await this.provider.embed([text], 'document');
      if (!first) {
        throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
      }
      vector = first;
    } catch (error) {
      const code = error instanceof EmbeddingError ? error.code : 'EMBEDDING_UNKNOWN_ERROR';
      const status = error instanceof EmbeddingError ? error.status : undefined;
      this.logger.warn({ productId, code, status }, 'Product embedding failed; marked FAILED');
      await this.products.markFailed(product);
      return 'failed';
    }

    const saved = await this.products.saveEmbedding(product, vector, textHash, this.clock.now());
    return saved ? 'indexed' : 'superseded';
  }
}
