import { Logger } from '@nestjs/common';

import { type CatalogCache } from '../cache/catalog-cache';
import { Clock } from '../common/time/clock';
import { resetDemo } from './demo-reset';
import { DemoResetService } from './demo-reset.service';

import type { EmbeddingProductIndexer } from '../ai/embedding-product.indexer';
import type { PrismaClient } from '../generated/prisma/client';

jest.mock('./demo-reset', () => ({ resetDemo: jest.fn() }));

const NOW = new Date('2026-12-17T10:00:00.000Z');

describe('DemoResetService (unit)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('resets at the current time, schedules changed products for indexing and returns counts', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.mocked(resetDemo).mockResolvedValue({
      productsRestored: 2,
      ordersDeleted: 5,
      sampleOrdersSeeded: 2,
      reindexProductIds: ['p1', 'p2'],
    });
    const prisma = {} as PrismaClient;
    const indexer = { productChanged: jest.fn().mockResolvedValue(undefined) };
    const clock = new Clock();
    jest.spyOn(clock, 'now').mockReturnValue(NOW);
    const cache = { invalidate: jest.fn().mockResolvedValue(undefined) };
    const service = new DemoResetService(
      prisma,
      indexer as unknown as EmbeddingProductIndexer,
      clock,
      cache as unknown as CatalogCache,
    );

    await expect(service.reset()).resolves.toEqual({
      productsRestored: 2,
      ordersDeleted: 5,
      sampleOrdersSeeded: 2,
    });
    expect(resetDemo).toHaveBeenCalledWith(prisma, NOW);
    expect(cache.invalidate).toHaveBeenCalledTimes(1);
    expect(indexer.productChanged.mock.calls).toEqual([['p1'], ['p2']]);
  });
});
