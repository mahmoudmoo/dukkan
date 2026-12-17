import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { Clock } from '../common/time/clock';
import { QueryVectorCache } from './query-vector-cache';
import { SearchLog } from './search-log';
import { SearchController } from './search.controller';
import { SearchRepository } from './search.repository';
import { SearchService } from './search.service';
import { SimilarProductsController } from './similar-products.controller';
import { SimilarProductsRepository } from './similar-products.repository';
import { SimilarProductsService } from './similar-products.service';

@Module({
  imports: [AiModule],
  controllers: [SearchController, SimilarProductsController],
  providers: [
    SearchLog,
    SearchRepository,
    SearchService,
    SimilarProductsRepository,
    SimilarProductsService,
    Clock,
    {
      provide: QueryVectorCache,
      inject: [Clock],
      useFactory: (clock: Clock) => new QueryVectorCache(clock),
    },
  ],
  exports: [SearchService],
})
export class SearchModule {}
