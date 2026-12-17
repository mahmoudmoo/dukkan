/**
 * `pnpm --filter @dukkan/api embed:backfill`: embeds every PENDING or FAILED product once
 * (after the seed, after an outage, or once GEMINI_API_KEY is set). The deploy workflow runs it
 * after the migrations. Reads DATABASE_URL, EMBEDDING_PROVIDER and GEMINI_API_KEY only.
 */
import { config as loadEnv } from 'dotenv';
import { pino } from 'pino';

import { createEmbeddingProvider } from '../src/ai/ai.providers';
import { EmbeddingCliEnvSchema, runEmbeddingBackfill } from '../src/ai/embedding-backfill';
import { EmbeddingProductIndexer } from '../src/ai/embedding-product.indexer';
import { ProductEmbeddingRepository } from '../src/ai/product-embedding.repository';
import { Clock } from '../src/common/time/clock';
import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';

const logger = pino({ name: 'embed-backfill' });

async function main(): Promise<void> {
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = EmbeddingCliEnvSchema.parse(process.env);
  if (env.EMBEDDING_PROVIDER === 'gemini' && env.GEMINI_API_KEY === undefined) {
    // Not an error: a deploy before the key is set keeps keyword search and skips this step.
    logger.warn('GEMINI_API_KEY is not set; products keep their status until it is');
    return;
  }

  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const products = new ProductEmbeddingRepository(prisma);
    const indexer = new EmbeddingProductIndexer(
      products,
      createEmbeddingProvider(env),
      new Clock(),
    );
    const report = await runEmbeddingBackfill({
      listStaleIds: (limit) => products.listStaleIds(limit),
      indexProduct: (id) => indexer.indexProduct(id),
    });
    logger.info({ report }, 'Embedding backfill finished');
    if (report.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : error, 'Embedding backfill failed');
  process.exitCode = 1;
});
