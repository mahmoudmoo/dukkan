// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AdminProductSchema, ApiErrorSchema, ReindexResultSchema } from '@dukkan/shared';

import { runEmbeddingBackfill } from '../../src/ai/embedding-backfill';
import { EmbeddingProductIndexer } from '../../src/ai/embedding-product.indexer';
import { EmbeddingError, EmbeddingProvider } from '../../src/ai/embedding-provider';
import { FakeEmbeddingProvider } from '../../src/ai/fake-embedding.provider';
import { ProductEmbeddingRepository } from '../../src/ai/product-embedding.repository';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import {
  createAdmin,
  createCategory,
  createProduct,
  createUser,
  fakeEmbedding,
} from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

/** The deterministic fake, counting calls, that fails while `failing` is set. */
class ControllableProvider extends EmbeddingProvider {
  private readonly fake = new FakeEmbeddingProvider();
  readonly model = this.fake.model;
  readonly minRelevantSimilarity = this.fake.minRelevantSimilarity;
  failing = false;
  calls = 0;

  embed(texts: readonly string[]): Promise<number[][]> {
    this.calls += 1;
    if (this.failing) {
      return Promise.reject(new EmbeddingError('EMBEDDING_UPSTREAM_ERROR', 503));
    }
    return this.fake.embed(texts);
  }
}

interface StoredEmbedding {
  embeddingStatus: string;
  dimensions: number | null;
  embeddedAt: Date | null;
  embeddingTextHash: string | null;
}

describe('Product embeddings (integration)', () => {
  const db = useTestDatabase();
  const provider = new ControllableProvider();
  let passwordHash: string;
  let app: INestApplication;
  let indexer: EmbeddingProductIndexer;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    indexer = app.get(EmbeddingProductIndexer);
  });

  beforeEach(() => {
    provider.failing = false;
    provider.calls = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  async function signIn(role: 'ADMIN' | 'CUSTOMER'): Promise<string> {
    const user =
      role === 'ADMIN'
        ? await createAdmin(db.prisma, { passwordHash })
        : await createUser(db.prisma, { passwordHash });
    const res = await request(server())
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    return new CookieJar().store(res).header();
  }

  async function stored(id: string): Promise<StoredEmbedding> {
    const [row] = await db.prisma.$queryRaw<StoredEmbedding[]>`
      SELECT "embeddingStatus"::text AS "embeddingStatus", vector_dims("embedding") AS "dimensions",
             "embeddedAt", "embeddingTextHash"
      FROM "Product" WHERE "id" = ${id}`;
    if (!row) {
      throw new Error(`No product ${id}`);
    }
    return row;
  }

  const body = {
    nameAr: 'مطحنة قهوة',
    nameEn: 'Coffee Grinder',
    descriptionAr: 'مطحنة للإسبريسو',
    descriptionEn: 'Burr grinder for espresso',
    categoryKey: 'home',
    priceEgp: 1200,
    compareAtPriceEgp: null,
    stock: 5,
    imageUrl: '/uploads/products/grinder.png',
  };

  describe('indexing after a save', () => {
    it('takes a new product from PENDING to INDEXED with a 768-dimension vector', async () => {
      await createCategory(db.prisma, { key: 'home', nameEn: 'Home', nameAr: 'المنزل' });
      const cookie = await signIn('ADMIN');

      const res = await request(server())
        .post('/admin/products')
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body)
        .expect(201);
      const created = AdminProductSchema.parse(res.body);
      expect(created.embeddingStatus).toBe('PENDING');
      await indexer.onIdle();

      expect(await stored(created.id)).toMatchObject({
        embeddingStatus: 'INDEXED',
        dimensions: 768,
        embeddedAt: expect.any(Date) as Date,
        embeddingTextHash: expect.stringMatching(/^[0-9a-f]{64}$/) as string,
      });
      // The stored vector is the one search will match: an Arabic query lands close to it.
      const [query] = await new FakeEmbeddingProvider().embed(['مطحنه قهوه']);
      const [{ similarity }] = (await db.prisma.$queryRaw<{ similarity: number }[]>`
        SELECT 1 - ("embedding" <=> ${`[${(query ?? []).join(',')}]`}::vector) AS "similarity"
        FROM "Product" WHERE "id" = ${created.id}`) as [{ similarity: number }];
      expect(similarity).toBeGreaterThan(0.3);
    });

    it('skips the embedding call when only the price changes, re-embeds when the text does', async () => {
      await createCategory(db.prisma, { key: 'home' });
      const cookie = await signIn('ADMIN');
      const created = AdminProductSchema.parse(
        (
          await request(server())
            .post('/admin/products')
            .set('Origin', ORIGIN)
            .set('Cookie', cookie)
            .send(body)
            .expect(201)
        ).body,
      );
      await indexer.onIdle();
      const first = await stored(created.id);
      const patch = (changes: object) =>
        request(server())
          .patch(`/admin/products/${created.id}`)
          .set('Origin', ORIGIN)
          .set('Cookie', cookie)
          .send(changes)
          .expect(200);

      await patch({ priceEgp: 999 });
      await indexer.onIdle();
      expect(provider.calls).toBe(1);
      expect(await stored(created.id)).toEqual(first);

      await patch({ nameEn: 'Electric Coffee Grinder' });
      await indexer.onIdle();
      expect(provider.calls).toBe(2);
      const second = await stored(created.id);
      expect(second.embeddingStatus).toBe('INDEXED');
      expect(second.embeddingTextHash).not.toBe(first.embeddingTextHash);
    });

    it('marks the product FAILED when the provider fails', async () => {
      await createCategory(db.prisma, { key: 'home' });
      const cookie = await signIn('ADMIN');
      provider.failing = true;

      const res = await request(server())
        .post('/admin/products')
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body)
        .expect(201);
      await indexer.onIdle();

      expect(await stored(AdminProductSchema.parse(res.body).id)).toMatchObject({
        embeddingStatus: 'FAILED',
        dimensions: null,
        embeddedAt: null,
      });
    });
  });

  describe('backfill', () => {
    it('embeds every PENDING and FAILED product once and leaves INDEXED ones alone', async () => {
      const category = await createCategory(db.prisma);
      const pending = await createProduct(db.prisma, category.id);
      const failed = await createProduct(db.prisma, category.id, { embeddingStatus: 'FAILED' });
      const indexed = await createProduct(
        db.prisma,
        category.id,
        {},
        { embedding: fakeEmbedding(1) },
      );

      const report = await runEmbeddingBackfill({
        listStaleIds: (limit) => app.get(ProductEmbeddingRepository).listStaleIds(limit),
        indexProduct: (id) => indexer.indexProduct(id),
      });

      expect(report).toEqual({ total: 2, indexed: 2, unchanged: 0, failed: 0, superseded: 0 });
      expect((await stored(pending.id)).embeddingStatus).toBe('INDEXED');
      expect((await stored(failed.id)).dimensions).toBe(768);
      expect(provider.calls).toBe(2);
      expect((await stored(indexed.id)).embeddingTextHash).toBeNull();
    });

    it('ends even when the provider keeps failing, leaving the products FAILED', async () => {
      const category = await createCategory(db.prisma);
      const product = await createProduct(db.prisma, category.id);
      provider.failing = true;

      const report = await runEmbeddingBackfill({
        listStaleIds: (limit) => app.get(ProductEmbeddingRepository).listStaleIds(limit),
        indexProduct: (id) => indexer.indexProduct(id),
      });

      expect(report).toMatchObject({ total: 1, failed: 1 });
      expect((await stored(product.id)).embeddingStatus).toBe('FAILED');
    });
  });

  describe('POST /admin/products/reindex', () => {
    const reindex = (cookie?: string) => {
      const call = request(server()).post('/admin/products/reindex').set('Origin', ORIGIN);
      return cookie === undefined ? call : call.set('Cookie', cookie);
    };

    it('needs a session (401) and the ADMIN role (403)', async () => {
      const customer = await signIn('CUSTOMER');

      const anonymous = await reindex().expect(401);
      const forbidden = await reindex(customer).expect(403);

      expect(ApiErrorSchema.parse(anonymous.body).error.code).toBe('UNAUTHORIZED');
      expect(ApiErrorSchema.parse(forbidden.body).error.code).toBe('FORBIDDEN');
    });

    it('schedules the stale products, answers 202, and allows one call a minute', async () => {
      const category = await createCategory(db.prisma);
      const pending = await createProduct(db.prisma, category.id);
      const failed = await createProduct(db.prisma, category.id, { embeddingStatus: 'FAILED' });
      await createProduct(db.prisma, category.id, {}, { embedding: fakeEmbedding(2) });
      const cookie = await signIn('ADMIN');

      const res = await reindex(cookie).expect(202);
      expect(ReindexResultSchema.parse(res.body)).toEqual({ queued: 2 });
      await indexer.onIdle();
      expect((await stored(pending.id)).embeddingStatus).toBe('INDEXED');
      expect((await stored(failed.id)).embeddingStatus).toBe('INDEXED');

      const limited = await reindex(cookie).expect(429);
      expect(ApiErrorSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
    });
  });
});
