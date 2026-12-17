import { Module } from '@nestjs/common';

import { CartModule } from '../cart/cart.module';
import { RateLimitModule } from '../common/throttler/rate-limit.module';
import { Clock } from '../common/time/clock';
import { SearchModule } from '../search/search.module';
import { AssistantActionsService } from './assistant-actions.service';
import { AssistantAgent } from './assistant.agent';
import { AssistantController } from './assistant.controller';
import { llmProvider } from './assistant.providers';
import { AssistantRepository } from './assistant.repository';
import { AssistantService } from './assistant.service';
import { AssistantTools } from './assistant.tools';

/** The shopping assistant (DUK-18): chat model, tools, conversations and pending actions. */
@Module({
  imports: [CartModule, SearchModule, RateLimitModule],
  controllers: [AssistantController],
  providers: [
    llmProvider,
    AssistantRepository,
    AssistantTools,
    AssistantAgent,
    AssistantService,
    AssistantActionsService,
    Clock,
  ],
})
export class AssistantModule {}
