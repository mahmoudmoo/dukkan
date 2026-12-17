import { z } from 'zod';

import type { IndexOutcome } from './embedding-product.indexer';

/** How many products a backfill looked at, by outcome. */
export type BackfillReport = Record<IndexOutcome, number> & { total: number };

/** A backfill never reads more than this many products in one run. */
export const BACKFILL_LIMIT = 10_000;

/**
 * Embeds every PENDING or FAILED product once, one at a time (gentle on the provider's rate
 * limit). A product that fails stays FAILED and is not retried in the same run, so the run always
 * ends; the admin reindex, the daily cron (at most `limit`) or the next deploy tries it again.
 */
export async function runEmbeddingBackfill(
  deps: {
    listStaleIds: (limit: number) => Promise<string[]>;
    indexProduct: (productId: string) => Promise<IndexOutcome>;
  },
  limit: number = BACKFILL_LIMIT,
): Promise<BackfillReport> {
  const report: BackfillReport = { total: 0, indexed: 0, unchanged: 0, failed: 0, superseded: 0 };
  for (const id of await deps.listStaleIds(limit)) {
    const outcome = await deps.indexProduct(id);
    report.total += 1;
    // eslint-disable-next-line security/detect-object-injection -- outcome is a closed union
    report[outcome] += 1;
  }
  return report;
}

/**
 * Environment of the command-line tools (`embed:backfill`, `ai:smoke-embed`): only the database
 * and the embedding settings, with the same defaults and production guard as the API.
 */
export const EmbeddingCliEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    EMBEDDING_PROVIDER: z.enum(['gemini', 'fake']).optional(),
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
  })
  .refine((env) => !(env.NODE_ENV === 'production' && env.EMBEDDING_PROVIDER === 'fake'), {
    path: ['EMBEDDING_PROVIDER'],
    error: 'cannot be "fake" when NODE_ENV=production',
  })
  .transform(({ EMBEDDING_PROVIDER, ...env }) => ({
    ...env,
    EMBEDDING_PROVIDER: EMBEDDING_PROVIDER ?? (env.NODE_ENV === 'production' ? 'gemini' : 'fake'),
  }));

export type EmbeddingCliEnv = z.infer<typeof EmbeddingCliEnvSchema>;
