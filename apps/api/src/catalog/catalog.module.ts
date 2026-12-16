import { Module } from '@nestjs/common';

import { AdminProductsController } from './admin-products.controller';
import { AdminProductsService } from './admin-products.service';
import { CatalogController } from './catalog.controller';
import { CatalogRepository } from './catalog.repository';
import { CatalogService } from './catalog.service';
import { NoopProductIndexer, PRODUCT_INDEXER } from './product-indexer';

@Module({
  controllers: [CatalogController, AdminProductsController],
  providers: [
    CatalogRepository,
    CatalogService,
    AdminProductsService,
    { provide: PRODUCT_INDEXER, useClass: NoopProductIndexer },
  ],
  exports: [CatalogRepository],
})
export class CatalogModule {}
