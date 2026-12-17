import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { Clock } from '../common/time/clock';
import { QueryVectorCache } from './query-vector-cache';
import { SearchController } from './search.controller';
import { SearchRepository } from './search.repository';
import { SearchService } from './search.service';

@Module({
  imports: [AiModule],
  controllers: [SearchController],
  providers: [
    SearchRepository,
    SearchService,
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
