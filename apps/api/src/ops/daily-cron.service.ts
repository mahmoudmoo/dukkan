import { Injectable, Logger } from '@nestjs/common';

import { EmbeddingProductIndexer } from '../ai/embedding-product.indexer';
import { Clock } from '../common/time/clock';
import { DailyCronRepository } from './daily-cron.repository';
import {
  CONVERSATION_RETENTION_DAYS,
  daysBefore,
  EMBEDDING_RETRY_LIMIT,
  GUEST_CART_RETENTION_DAYS,
  SEARCH_LOG_RETENTION_DAYS,
} from './retention';

/** Counts from one daily run. A step that failed is listed in `failedSteps` and counts 0. */
export interface DailyCronReport {
  expiredActions: number;
  deletedGuestCarts: number;
  deletedConversations: number;
  embeddingsRetried: number;
  embeddingsIndexed: number;
  embeddingsFailed: number;
  deletedSearchLogs: number;
  failedSteps: string[];
}

/**
 * The once-a-day housekeeping (Vercel Hobby allows one cron run per day). Every step is
 * idempotent and independent: one that fails is logged by name and the others still run, so a
 * database hiccup in one table does not leave the rest of the store uncleaned. Logs counts only.
 */
@Injectable()
export class DailyCronService {
  private readonly logger = new Logger(DailyCronService.name);

  constructor(
    private readonly repository: DailyCronRepository,
    private readonly indexer: EmbeddingProductIndexer,
    private readonly clock: Clock,
  ) {}

  async run(): Promise<DailyCronReport> {
    const now = this.clock.now();
    const report: DailyCronReport = {
      expiredActions: 0,
      deletedGuestCarts: 0,
      deletedConversations: 0,
      embeddingsRetried: 0,
      embeddingsIndexed: 0,
      embeddingsFailed: 0,
      deletedSearchLogs: 0,
      failedSteps: [],
    };
    const step = async (name: string, work: () => Promise<void>): Promise<void> => {
      try {
        await work();
      } catch (error) {
        report.failedSteps.push(name);
        const errorName = error instanceof Error ? error.name : 'UnknownError';
        this.logger.error({ step: name, errorName }, 'Daily cron step failed');
      }
    };

    await step('expirePendingActions', async () => {
      report.expiredActions = await this.repository.expirePendingActions(now);
    });
    await step('deleteIdleGuestCarts', async () => {
      report.deletedGuestCarts = await this.repository.deleteIdleGuestCarts(
        daysBefore(now, GUEST_CART_RETENTION_DAYS),
      );
    });
    await step('deleteIdleConversations', async () => {
      report.deletedConversations = await this.repository.deleteIdleConversations(
        daysBefore(now, CONVERSATION_RETENTION_DAYS),
      );
    });
    await step('retryEmbeddings', async () => {
      const embeddings = await this.indexer.retryStale(EMBEDDING_RETRY_LIMIT);
      report.embeddingsRetried = embeddings.total;
      report.embeddingsIndexed = embeddings.indexed + embeddings.unchanged;
      report.embeddingsFailed = embeddings.failed;
    });
    await step('deleteOldSearchLogs', async () => {
      report.deletedSearchLogs = await this.repository.deleteSearchLogsBefore(
        daysBefore(now, SEARCH_LOG_RETENTION_DAYS),
      );
    });

    this.logger.log({ report }, 'Daily cron finished');
    return report;
  }
}
