import { Inject, Injectable, Logger } from '@nestjs/common';

import { type DemoResetResult } from '@dukkan/shared';

import { EmbeddingProductIndexer } from '../ai/embedding-product.indexer';
import { CatalogCache } from '../cache/catalog-cache';
import { Clock } from '../common/time/clock';
import { PrismaService } from '../database/prisma.service';
import { resetDemo } from './demo-reset';

import type { PrismaClient } from '../generated/prisma/client';

/**
 * `POST /admin/reset-demo`: puts the public demo back as seeded (see `resetDemo`), then schedules
 * the products whose text changed for embedding, after the response like any product save.
 */
@Injectable()
export class DemoResetService {
  private readonly logger = new Logger(DemoResetService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaClient,
    private readonly indexer: EmbeddingProductIndexer,
    private readonly clock: Clock,
    private readonly cache: CatalogCache,
  ) {}

  async reset(): Promise<DemoResetResult> {
    const { reindexProductIds, ...result } = await resetDemo(this.prisma, this.clock.now());
    await this.cache.invalidate();
    for (const productId of reindexProductIds) {
      await this.indexer.productChanged(productId);
    }
    this.logger.log({ ...result, reindexed: reindexProductIds.length }, 'Demo data reset');
    return result;
  }
}
