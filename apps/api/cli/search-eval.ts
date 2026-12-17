/**
 * `pnpm --filter @dukkan/api search:eval`: runs the eval set (test/search-eval/cases.json) and
 * prints recall@5 and MRR per language as a Markdown table, plus p50/p95 `tookMs`. By hand only
 * with real embeddings (never in CI, Standards §7); CI runs the same cases with the fake.
 *
 * - In process (default): searches the database in DATABASE_URL with EMBEDDING_PROVIDER
 *   (`gemini` needs GEMINI_API_KEY). Products must be embedded first (`embed:backfill`).
 * - Against a deployed API: `pnpm --filter @dukkan/api search:eval --url https://<api host>`
 *   calls `GET /search` over HTTPS, which also measures the deployed latency. The cases fit in
 *   one minute's rate limit (30 searches per IP), so wait a minute between two runs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { config as loadEnv } from 'dotenv';

import { type SearchResponse, SearchResponseSchema } from '@dukkan/shared';

import { createEmbeddingProvider } from '../src/ai/ai.providers';
import { EmbeddingCliEnvSchema } from '../src/ai/embedding-backfill';
import { Clock } from '../src/common/time/clock';
import { resolveEnvFiles } from '../src/config/env-files';
import { createPrismaClient } from '../src/database/prisma-client';
import { QueryVectorCache } from '../src/search/query-vector-cache';
import {
  type EvalCase,
  EvalCasesSchema,
  formatSummary,
  percentile,
  scoreCase,
  summarize,
} from '../src/search/search-eval';
import { SearchRepository } from '../src/search/search.repository';
import { SearchService } from '../src/search/search.service';

type Search = (query: string) => Promise<SearchResponse>;

function loadCases(): EvalCase[] {
  const file = join(__dirname, '..', 'test', 'search-eval', 'cases.json');
  return EvalCasesSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

function urlArgument(argv: readonly string[]): URL | undefined {
  const index = argv.indexOf('--url');
  const value = index === -1 ? undefined : argv[index + 1];
  if (value === undefined) {
    return undefined;
  }
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('--url must be an https address (or localhost)');
  }
  return url;
}

function httpSearch(base: URL): Search {
  return async (query) => {
    const url = new URL('search', base.href.endsWith('/') ? base : new URL(`${base.href}/`));
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '5');
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      throw new Error(`GET /search answered HTTP ${String(response.status)}`);
    }
    return SearchResponseSchema.parse(await response.json());
  };
}

async function run(search: Search, cases: readonly EvalCase[]): Promise<void> {
  const scored = [];
  const timings: number[] = [];
  let degraded = 0;
  for (const item of cases) {
    const response = await search(item.query);
    const slugs = response.results.map((result) => result.product.slug);
    const score = scoreCase(item.expected, slugs);
    scored.push({ lang: item.lang, score });
    timings.push(response.tookMs);
    degraded += response.degraded ? 1 : 0;
    process.stdout.write(
      `${item.lang}  recall ${score.recall.toFixed(2)}  rr ${score.reciprocalRank.toFixed(2)}  ` +
        `${item.query}  →  ${slugs.slice(0, 5).join(', ') || '(none)'}\n`,
    );
  }
  process.stdout.write(`\n${formatSummary(summarize(scored))}\n\n`);
  process.stdout.write(
    `tookMs p50 ${String(percentile(timings, 50))}, p95 ${String(percentile(timings, 95))}` +
      ` over ${String(timings.length)} queries; degraded answers: ${String(degraded)}\n`,
  );
  if (degraded > 0) {
    process.stdout.write(
      'Some answers were degraded (no embedding): the numbers are keyword-only.\n',
    );
  }
}

async function main(): Promise<void> {
  const cases = loadCases();
  const base = urlArgument(process.argv.slice(2));
  if (base) {
    await run(httpSearch(base), cases);
    return;
  }

  loadEnv({ path: resolveEnvFiles(process.env.NODE_ENV, `${__dirname}/..`), quiet: true });
  const env = EmbeddingCliEnvSchema.parse(process.env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const provider = createEmbeddingProvider(env);
    process.stdout.write(`Embedding model: ${provider.model}\n\n`);
    const service = new SearchService(
      new SearchRepository(prisma),
      provider,
      new QueryVectorCache(new Clock()),
    );
    await run((query) => service.search({ q: query, limit: 5 }), cases);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `search:eval failed: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
