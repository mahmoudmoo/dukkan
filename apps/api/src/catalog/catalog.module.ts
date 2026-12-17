import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { EmbeddingProductIndexer } from '../ai/embedding-product.indexer';
import { AdminProductsController } from './admin-products.controller';
import { AdminProductsService } from './admin-products.service';
import { CatalogController } from './catalog.controller';
import { CatalogRepository } from './catalog.repository';
import { CatalogService } from './catalog.service';
import { PRODUCT_INDEXER } from './product-indexer';

@Module({
  imports: [AiModule],
  controllers: [CatalogController, AdminProductsController],
  providers: [
    CatalogRepository,
    CatalogService,
    AdminProductsService,
    { provide: PRODUCT_INDEXER, useExisting: EmbeddingProductIndexer },
  ],
  exports: [CatalogRepository],
})
export class CatalogModule {}
