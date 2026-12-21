// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ProductDetailSchema, ProductPageSchema } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { CacheStore, MemoryCacheStore } from '../../src/cache/cache-store';
import { CATALOG_CACHE_KEY } from '../../src/cache/catalog-cache';
import { PRODUCT_INDEXER, type ProductIndexer } from '../../src/catalog/product-indexer';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createAdmin, createCategory, createProduct } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';

/**
 * The catalog cache with the whole app and a real Postgres. Redis is stood in for by the
 * in-memory store, which behaves like the Upstash one (one hash, whole-hash TTL), so no network
 * is involved.
 */
describe('Catalog cache (integration)', () => {
  const db = useTestDatabase();
  const store = new MemoryCacheStore();
  const indexer = {
    productChanged: jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined),
    reindexStale: jest.fn<Promise<number>, []>().mockResolvedValue(0),
  };
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PRODUCT_INDEXER)
      .useValue(indexer satisfies ProductIndexer)
      .overrideProvider(CacheStore)
      .useValue(store)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => store.delete(CATALOG_CACHE_KEY));

  afterAll(async () => {
    await app.close();
  });

  async function adminCookie(): Promise<string> {
    const user = await createAdmin(db.prisma, { passwordHash });
    const res = await request(server())
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    return new CookieJar().store(res).header();
  }

  const priceOf = async (slug: string) =>
    ProductDetailSchema.parse((await request(server()).get(`/products/${slug}`).expect(200)).body)
      .priceEgp;

  it('serves a repeated read from the cache until an admin saves the product', async () => {
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id, { slug: 'mat', priceEgp: 300 });
    await expect(priceOf('mat')).resolves.toBe(300);

    // A change behind the API's back is not seen: the answer comes from the cache.
    await db.prisma.product.update({ where: { id: product.id }, data: { priceEgp: 250 } });
    await expect(priceOf('mat')).resolves.toBe(300);

    // An admin save empties the cache, so the next read is fresh.
    await request(server())
      .patch(`/admin/products/${product.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', await adminCookie())
      .send({ priceEgp: 199 })
      .expect(200);
    await expect(priceOf('mat')).resolves.toBe(199);
  });

  it('caches product lists by their query, and a new product shows after it is created', async () => {
    const category = await createCategory(db.prisma, { key: 'sports' });
    await createProduct(db.prisma, category.id);
    const totalOf = async (path: string) =>
      ProductPageSchema.parse((await request(server()).get(path).expect(200)).body).total;

    await expect(totalOf('/products')).resolves.toBe(1);
    await expect(totalOf('/products?category=sports')).resolves.toBe(1);

    await request(server())
      .post('/admin/products')
      .set('Origin', ORIGIN)
      .set('Cookie', await adminCookie())
      .send({
        nameAr: 'كرة',
        nameEn: 'Ball',
        descriptionAr: 'كرة قدم',
        descriptionEn: 'A football',
        categoryKey: 'sports',
        priceEgp: 400,
        stock: 5,
        imageUrl: '/uploads/products/ball.png',
        active: true,
      })
      .expect(201);

    await expect(totalOf('/products')).resolves.toBe(2);
    await expect(totalOf('/products?category=sports')).resolves.toBe(2);
  });

  it('does not cache a 404, so a product shows as soon as it exists', async () => {
    const category = await createCategory(db.prisma);
    await request(server()).get('/products/late-mat').expect(404);

    await createProduct(db.prisma, category.id, { slug: 'late-mat' });

    await request(server()).get('/products/late-mat').expect(200);
  });
});
