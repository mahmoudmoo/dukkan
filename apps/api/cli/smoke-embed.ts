/**
 * `pnpm --filter @dukkan/api ai:smoke-embed`: one real call to Gemini, by hand only (never in CI,
 * Standards §7). Needs GEMINI_API_KEY in the environment or apps/api/.env. Prints the vector
 * length, the similarity of "yoga mat" and "مرتبة يوجا", and how close an Arabic query, an English
 * query and an unrelated text land to a product.
 */
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

import { EMBEDDING_DIMENSIONS } from '../src/ai/embedding-provider';
import { GeminiEmbeddingProvider } from '../src/ai/gemini-embedding.provider';
import { resolveEnvFiles } from '../src/config/env-files';

const dot = (a: readonly number[], b: readonly number[]) =>
  // eslint-disable-next-line security/detect-object-injection -- index is a numeric array position
  a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);

async function main(): Promise<void> {
  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const apiKey = z
    .string()
    .trim()
    .min(1, 'GEMINI_API_KEY is not set')
    .parse(process.env.GEMINI_API_KEY);
  const provider = new GeminiEmbeddingProvider(apiKey);

  // The pair the issue checks: an English and an Arabic name for the same thing (expect > 0.7).
  const [english, arabic] = await provider.embed(['yoga mat', 'مرتبة يوجا'], 'query');
  const [product] = await provider.embed(
    ['Coffee grinder | مطحنة قهوة | Home / المنزل | Burr grinder for espresso | مطحنة للإسبريسو'],
    'document',
  );
  const queries = ['مطحنه قهوه', 'something to grind coffee beans', 'running shoes'];
  const vectors = await provider.embed(queries, 'query');
  if (!english || !arabic || !product) {
    throw new Error('No vector returned');
  }

  process.stdout.write(`dimensions: ${product.length} (expected ${EMBEDDING_DIMENSIONS})\n`);
  process.stdout.write(`cosine("yoga mat", "مرتبة يوجا") = ${dot(english, arabic).toFixed(3)}\n`);
  queries.forEach((query, index) => {
    // eslint-disable-next-line security/detect-object-injection -- index is a numeric array position
    const vector = vectors[index] ?? [];
    process.stdout.write(`cosine(product, "${query}") = ${dot(product, vector).toFixed(3)}\n`);
  });
}

main().catch((error: unknown) => {
  process.stderr.write(
    `smoke-embed failed: ${error instanceof Error ? error.message : 'unknown'}\n`,
  );
  process.exitCode = 1;
});
