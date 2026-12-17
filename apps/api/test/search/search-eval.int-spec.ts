// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { seedDemo } from '../../prisma/seed/seed-demo';
import { runEmbeddingBackfill } from '../../src/ai/embedding-backfill';
import { EmbeddingProductIndexer } from '../../src/ai/embedding-product.indexer';
import { EmbeddingProvider } from '../../src/ai/embedding-provider';
import { FakeEmbeddingProvider } from '../../src/ai/fake-embedding.provider';
import { ProductEmbeddingRepository } from '../../src/ai/product-embedding.repository';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import {
  type CaseScore,
  type EvalCase,
  EvalCasesSchema,
  scoreCase,
  summarize,
} from '../../src/search/search-eval';
import { SearchService } from '../../src/search/search.service';
import { useTestDatabase } from '../db';

const CI_MIN_RECALL_AT_5 = 0.9;
const CI_MIN_MRR = 0.7;

const cases: EvalCase[] = EvalCasesSchema.parse(
  JSON.parse(readFileSync(join(__dirname, '..', 'search-eval', 'cases.json'), 'utf8')),
);

/**
 * The eval set's CI runner, with the deterministic fake embeddings (never Gemini in CI). The fake
 * only knows shared words, so these numbers measure the plumbing (folding, stopwords, prefixes,
 * the keyword leg over the seeded tags, fusion), not the model: the real recall comes from
 * `pnpm --filter @dukkan/api search:eval` with Gemini.
 */
describe('Search eval set (integration, fake embeddings)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let searchService: SearchService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(new FakeEmbeddingProvider())
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    searchService = app.get(SearchService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function seedAndIndex(): Promise<void> {
    await seedDemo({
      prisma: db.prisma,
      adminPassword: 'eval-admin-password',
      shopperPassword: 'eval-shopper-password',
      now: new Date('2026-12-17T12:00:00Z'),
    });
    const indexer = app.get(EmbeddingProductIndexer);
    const products = app.get(ProductEmbeddingRepository);
    const report = await runEmbeddingBackfill({
      listStaleIds: (limit) => products.listStaleIds(limit),
      indexProduct: (id) => indexer.indexProduct(id),
    });
    expect(report).toMatchObject({ total: 13, indexed: 13 });
  }

  it('runs every case against the seeded catalog and scores it', async () => {
    await seedAndIndex();
    const slugs = new Set(
      (await db.prisma.product.findMany({ select: { slug: true } })).map((row) => row.slug),
    );
    const scored: { lang: EvalCase['lang']; score: CaseScore }[] = [];

    for (const item of cases) {
      for (const slug of item.expected) {
        expect(slugs).toContain(slug);
      }
      const response = await searchService.search({ q: item.query, limit: 5 });
      expect(response.degraded).toBe(false);
      expect(response.results.length).toBeLessThanOrEqual(5);
      scored.push({
        lang: item.lang,
        score: scoreCase(
          item.expected,
          response.results.map((result) => result.product.slug),
        ),
      });
    }

    const summary = summarize(scored);
    expect(summary.map((row) => row.cases)).toEqual([12, 12, 24]);
    // A regression floor for the plumbing: with the fake every expected product is reached
    // through the seeded tags and descriptions today (recall 1.0). Gemini's own target (0.85)
    // is checked by hand with `search:eval`.
    for (const row of summary) {
      expect(row.recallAt5).toBeGreaterThanOrEqual(CI_MIN_RECALL_AT_5);
      expect(row.mrr).toBeGreaterThanOrEqual(CI_MIN_MRR);
    }
  });
});
