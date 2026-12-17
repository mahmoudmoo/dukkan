// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ApiErrorSchema,
  type SimilarProductsResponse,
  SimilarProductsResponseSchema,
} from '@dukkan/shared';

import { EmbeddingProvider } from '../../src/ai/embedding-provider';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { SIMILAR_CACHE_CONTROL } from '../../src/search/similar-products.controller';
import { useTestDatabase } from '../db';
import { createCategory, createProduct, fakeEmbedding } from '../factories';

import type { App } from 'supertest/types';

/** Fails the test if anything asks the embedding model: similar products use stored vectors only. */
class NoCallsProvider extends EmbeddingProvider {
  readonly model = 'no-calls';
  readonly minRelevantSimilarity = 0.5;
  calls = 0;

  embed(): Promise<number[][]> {
    this.calls += 1;
    return Promise.reject(new Error('similar products must not embed anything'));
  }
}

/** `base` mixed with a little of `other`: the more `weight`, the further from `base`. */
function near(base: number[], other: number[], weight: number): number[] {
  // eslint-disable-next-line security/detect-object-injection -- index is a numeric array position
  const mixed = base.map((value, index) => value + weight * (other[index] ?? 0));
  const length = Math.hypot(...mixed);
  return mixed.map((value) => value / length);
}

// fakeEmbedding(1) and fakeEmbedding(35) are about orthogonal (see search.int-spec.ts).
const BASE = fakeEmbedding(1);
const OTHER = fakeEmbedding(35);

describe('GET /products/:slug/similar (integration)', () => {
  const db = useTestDatabase();
  const provider = new NoCallsProvider();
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
    provider.calls = 0;
  });

  afterEach(() => {
    expect(provider.calls).toBe(0);
  });

  afterAll(async () => {
    await app.close();
  });

  async function similar(slug: string, query: Record<string, string> = {}) {
    const res = await request(server()).get(`/products/${slug}/similar`).query(query).expect(200);
    return { body: SimilarProductsResponseSchema.parse(res.body), res };
  }

  const slugsOf = (body: SimilarProductsResponse) => body.items.map((item) => item.slug);

  it('orders neighbours by distance, without the product itself, across categories', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    const sports = await createCategory(db.prisma, { key: 'sports' });
    await createProduct(db.prisma, home.id, { slug: 'source' }, { embedding: BASE });
    await createProduct(db.prisma, home.id, { slug: 'far' }, { embedding: OTHER });
    await createProduct(
      db.prisma,
      sports.id,
      { slug: 'closest' },
      { embedding: near(BASE, OTHER, 0.1) },
    );
    await createProduct(
      db.prisma,
      home.id,
      { slug: 'middle' },
      { embedding: near(BASE, OTHER, 0.6) },
    );

    const { body, res } = await similar('source');

    expect(body.basis).toBe('meaning');
    expect(slugsOf(body)).toEqual(['closest', 'middle', 'far']);
    expect(res.headers['cache-control']).toBe(SIMILAR_CACHE_CONTROL);
  });

  it('skips inactive products and ones without an up-to-date vector', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await createProduct(db.prisma, home.id, { slug: 'source' }, { embedding: BASE });
    await createProduct(db.prisma, home.id, { slug: 'hidden', active: false }, { embedding: BASE });
    const pending = await createProduct(
      db.prisma,
      home.id,
      { slug: 'pending' },
      { embedding: BASE },
    );
    await db.prisma.product.update({
      where: { id: pending.id },
      data: { embeddingStatus: 'PENDING' },
    });
    await createProduct(db.prisma, home.id, { slug: 'no-vector' });
    await createProduct(db.prisma, home.id, { slug: 'visible' }, { embedding: OTHER });

    expect(slugsOf((await similar('source')).body)).toEqual(['visible']);
  });

  it('honours the limit', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await createProduct(db.prisma, home.id, { slug: 'source' }, { embedding: BASE });
    for (const weight of [0.1, 0.2, 0.3]) {
      await createProduct(db.prisma, home.id, {}, { embedding: near(BASE, OTHER, weight) });
    }

    expect((await similar('source', { limit: '2' })).body.items).toHaveLength(2);
  });

  it('falls back to the newest products of the category while the product is not indexed', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    const sports = await createCategory(db.prisma, { key: 'sports' });
    await createProduct(db.prisma, home.id, { slug: 'source' });
    await createProduct(db.prisma, home.id, {
      slug: 'older',
      createdAt: new Date('2026-12-01T10:00:00Z'),
    });
    await createProduct(db.prisma, home.id, {
      slug: 'newer',
      createdAt: new Date('2026-12-10T10:00:00Z'),
    });
    await createProduct(db.prisma, home.id, { slug: 'hidden', active: false });
    await createProduct(db.prisma, sports.id, { slug: 'other-category' }, { embedding: BASE });

    const { body } = await similar('source');

    expect(body.basis).toBe('category');
    expect(slugsOf(body)).toEqual(['newer', 'older']);
  });

  it('is a 404 for an unknown or inactive product', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await createProduct(db.prisma, home.id, { slug: 'hidden', active: false }, { embedding: BASE });

    for (const slug of ['missing', 'hidden']) {
      const res = await request(server()).get(`/products/${slug}/similar`).expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
    }
  });

  it('rejects a limit over the cap or a malformed slug', async () => {
    const home = await createCategory(db.prisma, { key: 'home' });
    await createProduct(db.prisma, home.id, { slug: 'source' }, { embedding: BASE });

    await request(server()).get('/products/source/similar').query({ limit: '9' }).expect(400);
    await request(server()).get('/products/Bad_Slug/similar').expect(400);
  });
});
