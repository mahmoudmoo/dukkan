import { Logger } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { DailyCronService } from './daily-cron.service';
import { EMBEDDING_RETRY_LIMIT } from './retention';

import type { EmbeddingProductIndexer } from '../ai/embedding-product.indexer';
import type { DailyCronRepository } from './daily-cron.repository';

const NOW = new Date('2026-12-17T03:00:00.000Z');

function setup() {
  const repository = {
    expirePendingActions: jest.fn().mockResolvedValue(2),
    deleteIdleGuestCarts: jest.fn().mockResolvedValue(3),
    deleteIdleConversations: jest.fn().mockResolvedValue(4),
    deleteSearchLogsBefore: jest.fn().mockResolvedValue(5),
  };
  const indexer = {
    retryStale: jest
      .fn()
      .mockResolvedValue({ total: 6, indexed: 3, unchanged: 1, failed: 1, superseded: 1 }),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const service = new DailyCronService(
    repository as unknown as DailyCronRepository,
    indexer as unknown as EmbeddingProductIndexer,
    clock,
  );
  return { service, repository, indexer };
}

describe('DailyCronService (unit)', () => {
  let log: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('runs every step with its own cutoff and reports the counts', async () => {
    const { service, repository, indexer } = setup();

    await expect(service.run()).resolves.toEqual({
      expiredActions: 2,
      deletedGuestCarts: 3,
      deletedConversations: 4,
      embeddingsRetried: 6,
      embeddingsIndexed: 4,
      embeddingsFailed: 1,
      deletedSearchLogs: 5,
      failedSteps: [],
    });
    expect(repository.expirePendingActions).toHaveBeenCalledWith(NOW);
    expect(repository.deleteIdleGuestCarts).toHaveBeenCalledWith(
      new Date('2026-11-17T03:00:00.000Z'),
    );
    expect(repository.deleteIdleConversations).toHaveBeenCalledWith(
      new Date('2026-11-17T03:00:00.000Z'),
    );
    expect(repository.deleteSearchLogsBefore).toHaveBeenCalledWith(
      new Date('2026-09-18T03:00:00.000Z'),
    );
    expect(indexer.retryStale).toHaveBeenCalledWith(EMBEDDING_RETRY_LIMIT);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ report: expect.objectContaining({ failedSteps: [] }) as unknown }),
      'Daily cron finished',
    );
  });

  it('keeps going when a step fails, and logs only the step and the error name', async () => {
    const { service, repository } = setup();
    repository.deleteIdleGuestCarts.mockRejectedValue(
      new TypeError('relation "Cart" … secret detail'),
    );

    const report = await service.run();

    expect(report.failedSteps).toEqual(['deleteIdleGuestCarts']);
    expect(report.deletedGuestCarts).toBe(0);
    expect(report.deletedSearchLogs).toBe(5);
    expect(repository.deleteSearchLogsBefore).toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      { step: 'deleteIdleGuestCarts', errorName: 'TypeError' },
      'Daily cron step failed',
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret detail');
  });

  it('names a thrown non-Error as UnknownError', async () => {
    const { service, indexer } = setup();
    indexer.retryStale.mockRejectedValue('boom');

    const report = await service.run();

    expect(report.failedSteps).toEqual(['retryEmbeddings']);
    expect(error).toHaveBeenCalledWith(
      { step: 'retryEmbeddings', errorName: 'UnknownError' },
      'Daily cron step failed',
    );
  });
});
