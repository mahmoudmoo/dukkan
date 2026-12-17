import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { embeddingProvider } from './ai.providers';
import { EmbeddingProductIndexer } from './embedding-product.indexer';
import { ProductEmbeddingRepository } from './product-embedding.repository';

/**
 * Embeddings for semantic search. Exports the provider (search embeds queries with it, DUK-15)
 * and the product indexer (the catalog binds it to its `PRODUCT_INDEXER` token).
 */
@Module({
  providers: [embeddingProvider, ProductEmbeddingRepository, EmbeddingProductIndexer, Clock],
  exports: [embeddingProvider, EmbeddingProductIndexer],
})
export class AiModule {}
