// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, type SearchResponse, SearchResponseSchema } from '@dukkan/shared';

import { EmbeddingError, EmbeddingProvider } from '../../src/ai/embedding-provider';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PUBLIC_CACHE_CONTROL } from '../../src/catalog/catalog.controller';
import { buildSearchText } from '../../src/common/text/normalize';
import { QueryVectorCache } from '../../src/search/query-vector-cache';
import { searchQueryHash } from '../../src/search/search-log';
import { useTestDatabase } from '../db';
import { createCategory, createProduct, fakeEmbedding } from '../factories';

import type { App } from 'supertest/types';

/** Gives each known query a fixed vector (unknown queries a vector close to nothing). */
class QueryVectorProvider extends EmbeddingProvider {
  readonly model = 'query-vectors';
  readonly minRelevantSimilarity = 0.5;
  readonly vectors = new Map<string, number[]>();
  failing = false;
  calls = 0;

  embed(texts: readonly string[]): Promise<number[][]> {
    this.calls += 1;
    if (this.failing) {
      return Promise.reject(new EmbeddingError('EMBEDDING_UPSTREAM_ERROR', 503));
    }
    return Promise.resolve(texts.map((text) => this.vectors.get(text) ?? NOISE));
  }
}

// fakeEmbedding(a) and fakeEmbedding(b) have a cosine of cos(31·(b − a)): these three seeds give
// vectors about orthogonal (or opposite) to each other, so only the intended product is near.
const COZY = fakeEmbedding(1);
const GRIND = fakeEmbedding(35);
const NOISE = fakeEmbedding(54);

/** Close to `GRIND` (cosine ≈ 0.96) but not equal, so it ranks second to it. */
const NEAR_GRIND = ((): number[] => {
  // eslint-disable-next-line security/detect-object-injection -- index is a numeric array position
  const mixed = GRIND.map((value, index) => value + 0.3 * (COZY[index] ?? 0));
  const length = Math.hypot(...mixed);
  return mixed.map((value) => value / length);
})();

describe('GET /search (integration)', () => {
  const db = useTestDatabase();
  const provider = new QueryVectorProvider();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    app.get(QueryVectorCache).clear();
    provider.failing = false;
    provider.calls = 0;
    provider.vectors.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  async function search(query: Record<string, string>): Promise<SearchResponse> {
    const res = await request(server()).get('/search').query(query).expect(200);
    return SearchResponseSchema.parse(res.body);
  }

  const slugsOf = (response: SearchResponse) => response.results.map((r) => r.product.slug);

  /** A product whose folded text is exactly these words (plus its names). */
  async function product(
    categoryId: string,
    fields: { slug: string; nameEn: string; nameAr?: string; priceEgp?: number; active?: boolean },
    embedding?: number[],
  ) {
    const names = {
      nameAr: fields.nameAr ?? 'منتج',
      nameEn: fields.nameEn,
      descriptionAr: '',
      descriptionEn: '',
    };
    return createProduct(
      db.prisma,
      categoryId,
      {
        ...names,
        slug: fields.slug,
        priceEgp: fields.priceEgp ?? 500,
        active: fields.active ?? true,
        searchText: buildSearchText(names),
      },
      embedding ? { embedding } : {},
    );
  }

  it('finds a product by meaning alone, with its match percent', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await product(home.id, { slug: 'wool-blanket', nameEn: 'Wool Blanket' }, COZY);
    await product(home.id, { slug: 'desk-lamp', nameEn: 'Desk Lamp' }, GRIND);
    provider.vectors.set('cozy winter', COZY);

    const response = await search({ q: 'Cozy winter' });

    expect(response.results).toEqual([
      expect.objectContaining({ matchedBy: 'meaning', matchPercent: 100 }),
    ]);
    expect(slugsOf(response)).toEqual(['wool-blanket']);
    expect(response).toMatchObject({ query: 'Cozy winter', degraded: false });
  });

  it('counts each search for the overview by its hash and result count, never its text', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await product(home.id, { slug: 'desk-lamp', nameEn: 'Desk Lamp' }, GRIND);

    await search({ q: 'Desk lamp' });

    const rows = await db.prisma.searchLog.findMany();
    expect(rows).toEqual([
      expect.objectContaining({ queryHash: searchQueryHash('desk lamp'), resultCount: 1 }),
    ]);
    expect(JSON.stringify(rows).toLowerCase()).not.toContain('lamp');
  });

  it('finds a product by its words, Arabic spelling and prefixes folded, without a percent', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await product(home.id, { slug: 'coffee-grinder', nameEn: 'Grinder', nameAr: 'مطحنة قهوة' });

    const response = await search({ q: 'عايز مطحنه للقهوة' });

    expect(slugsOf(response)).toEqual(['coffee-grinder']);
    expect(response.results[0]).toMatchObject({ matchedBy: 'words', matchPercent: null });
  });

  it('ranks a product both legs found above one found by a single leg', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    // Meaning ranks: a-meaning 1, c-both 2. Words ranks: c-both 1 (2 words), b-words 2.
    await product(home.id, { slug: 'a-meaning', nameEn: 'Burr Mill' }, GRIND);
    await product(home.id, { slug: 'b-words', nameEn: 'Coffee Beans' });
    await product(home.id, { slug: 'c-both', nameEn: 'Coffee Grinder' }, NEAR_GRIND);
    provider.vectors.set('coffee grinder', GRIND);

    const response = await search({ q: 'coffee grinder' });

    expect(response.results.map((r) => [r.product.slug, r.matchedBy, r.matchPercent])).toEqual([
      ['c-both', 'both', 96],
      ['a-meaning', 'meaning', 100],
      ['b-words', 'words', null],
    ]);
  });

  it('never returns an inactive product, or a meaning match whose vector is not INDEXED', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await product(home.id, { slug: 'hidden', nameEn: 'Coffee Grinder', active: false }, GRIND);
    const pending = await product(home.id, { slug: 'pending', nameEn: 'Burr Mill' }, GRIND);
    await db.prisma.product.update({
      where: { id: pending.id },
      data: { embeddingStatus: 'PENDING' },
    });
    await product(home.id, { slug: 'visible', nameEn: 'Coffee Mug' });
    provider.vectors.set('coffee', GRIND);

    const response = await search({ q: 'coffee' });

    expect(slugsOf(response)).toEqual(['visible']);
  });

  it('combines the category and price filters on both legs', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    const sports = await createCategory(db.prisma, { key: 'sports' });
    await product(home.id, { slug: 'cheap-home', nameEn: 'Gift Mug', priceEgp: 300 }, COZY);
    await product(home.id, { slug: 'dear-home', nameEn: 'Gift Grinder', priceEgp: 1500 }, COZY);
    await product(sports.id, { slug: 'cheap-sports', nameEn: 'Gift Bottle', priceEgp: 200 }, COZY);
    provider.vectors.set('gift', COZY);

    expect(slugsOf(await search({ q: 'gift', category: 'home', maxPrice: '1000' }))).toEqual([
      'cheap-home',
    ]);
    expect(slugsOf(await search({ q: 'gift', maxPrice: '1000' })).sort()).toEqual([
      'cheap-home',
      'cheap-sports',
    ]);
    expect(slugsOf(await search({ q: 'gift', category: 'sports' }))).toEqual(['cheap-sports']);
    expect(await search({ q: 'gift', category: 'fashion' })).toMatchObject({ results: [] });
  });

  it('honours the limit', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    for (const n of [1, 2, 3]) {
      await product(home.id, { slug: `mug-${String(n)}`, nameEn: `Mug ${String(n)}` });
    }

    expect(await search({ q: 'mug', limit: '2' })).toMatchObject({
      results: [expect.anything(), expect.anything()],
    });
  });

  it('lets shared caches keep a full answer', async () => {
    const res = await request(server()).get('/search').query({ q: 'mug' }).expect(200);

    expect(res.headers['cache-control']).toBe(PUBLIC_CACHE_CONTROL);
  });

  it('answers from keywords alone, degraded and uncached, when the provider fails', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await product(home.id, { slug: 'coffee-grinder', nameEn: 'Coffee Grinder' }, GRIND);
    await product(home.id, { slug: 'burr-mill', nameEn: 'Burr Mill' }, GRIND);
    provider.failing = true;

    const res = await request(server()).get('/search').query({ q: 'coffee' }).expect(200);
    const response = SearchResponseSchema.parse(res.body);

    expect(response.degraded).toBe(true);
    expect(response.results.map((r) => [r.product.slug, r.matchedBy])).toEqual([
      ['coffee-grinder', 'words'],
    ]);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each([
    ['no q', {}],
    ['a blank q', { q: '   ' }],
    ['a q over 200 characters', { q: 'a'.repeat(201) }],
    ['a limit over 24', { q: 'mug', limit: '25' }],
    ['a price that is not a number', { q: 'mug', maxPrice: 'cheap' }],
  ])('refuses %s with 400 VALIDATION_ERROR', async (_case, query) => {
    const res = await request(server()).get('/search').query(query).expect(400);

    expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(provider.calls).toBe(0);
  });

  it('allows 30 searches a minute per IP, then answers 429 RATE_LIMITED', async () => {
    for (let n = 0; n < 30; n += 1) {
      await request(server())
        .get('/search')
        .query({ q: `mug ${String(n)}` })
        .expect(200);
    }

    const limited = await request(server()).get('/search').query({ q: 'mug' }).expect(429);

    expect(ApiErrorSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
  });
});
