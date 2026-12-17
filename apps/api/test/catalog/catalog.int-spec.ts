// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  AdminProductPageSchema,
  AdminProductSchema,
  ApiErrorSchema,
  CategorySchema,
  PRODUCT_IMAGE_MAX_BYTES,
  ProductDetailSchema,
  ProductPageSchema,
  UploadedImageSchema,
} from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { PRODUCT_INDEXER, type ProductIndexer } from '../../src/catalog/product-indexer';
import { CookieJar } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { createAdmin, createCategory, createProduct, createUser } from '../factories';
import { JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from '../fixtures/images';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const PUBLIC_CACHE = 'public, s-maxage=60, stale-while-revalidate=300';

describe('Catalog (integration)', () => {
  const db = useTestDatabase();
  const indexer = {
    productChanged: jest.fn<Promise<void>, [string]>(),
    reindexStale: jest.fn<Promise<number>, []>(),
  };
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const uploadsDir = process.env.BLOB_LOCAL_DIR ?? '';

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PRODUCT_INDEXER)
      .useValue(indexer satisfies ProductIndexer)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    indexer.productChanged.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
    await rm(uploadsDir, { recursive: true, force: true });
  });

  /** Signs a user in by password; returns the `Cookie` header of their browser. */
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

  const admin = {
    get: (path: string, cookie: string) => request(server()).get(path).set('Cookie', cookie),
    post: (path: string, cookie: string) =>
      request(server()).post(path).set('Origin', ORIGIN).set('Cookie', cookie),
    patch: (path: string, cookie: string) =>
      request(server()).patch(path).set('Origin', ORIGIN).set('Cookie', cookie),
  };

  function errorCode(body: unknown): string {
    return ApiErrorSchema.parse(body).error.code;
  }

  describe('GET /categories', () => {
    it('lists categories in display order with their active product count', async () => {
      const home = await createCategory(db.prisma, { key: 'home', sortOrder: 2 });
      const sports = await createCategory(db.prisma, { key: 'sports', sortOrder: 1 });
      await createProduct(db.prisma, home.id);
      await createProduct(db.prisma, home.id, { active: false });
      await createProduct(db.prisma, sports.id);
      await createProduct(db.prisma, sports.id);

      const res = await request(server()).get('/categories').expect(200);

      expect(res.headers['cache-control']).toBe(PUBLIC_CACHE);
      const categories = CategorySchema.array().parse(res.body);
      expect(categories.map(({ key, productCount }) => [key, productCount])).toEqual([
        ['sports', 2],
        ['home', 1],
      ]);
    });
  });

  describe('GET /products', () => {
    it('never lists inactive products and pages through the rest', async () => {
      const category = await createCategory(db.prisma);
      for (let i = 0; i < 5; i += 1) {
        await createProduct(db.prisma, category.id);
      }
      await createProduct(db.prisma, category.id, { active: false, slug: 'hidden-mat' });

      const first = ProductPageSchema.parse(
        (await request(server()).get('/products?pageSize=2').expect(200)).body,
      );
      const third = ProductPageSchema.parse(
        (await request(server()).get('/products?pageSize=2&page=3').expect(200)).body,
      );

      expect(first).toMatchObject({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
      expect(third.items).toHaveLength(1);
      const slugs = [...first.items, ...third.items].map(({ slug }) => slug);
      expect(slugs).not.toContain('hidden-mat');
    });

    it('filters by category and max price, and sorts by price', async () => {
      const sports = await createCategory(db.prisma, { key: 'sports' });
      const home = await createCategory(db.prisma, { key: 'home' });
      await createProduct(db.prisma, sports.id, { slug: 'ball', priceEgp: 300 });
      await createProduct(db.prisma, sports.id, { slug: 'mat', priceEgp: 150 });
      await createProduct(db.prisma, sports.id, { slug: 'bike', priceEgp: 9000 });
      await createProduct(db.prisma, home.id, { slug: 'lamp', priceEgp: 100 });

      const res = await request(server())
        .get('/products?category=sports&maxPrice=500&sort=price_desc')
        .expect(200);

      expect(res.headers['cache-control']).toBe(PUBLIC_CACHE);
      expect(ProductPageSchema.parse(res.body).items.map(({ slug }) => slug)).toEqual([
        'ball',
        'mat',
      ]);
      const asc = ProductPageSchema.parse(
        (await request(server()).get('/products?sort=price_asc').expect(200)).body,
      );
      expect(asc.items.map(({ slug }) => slug)).toEqual(['lamp', 'mat', 'ball', 'bike']);
    });

    it('features in-stock discounted products first and sorts newest by creation', async () => {
      const category = await createCategory(db.prisma);
      const day = (n: number) => new Date(Date.UTC(2026, 0, n));
      await createProduct(db.prisma, category.id, {
        slug: 'sold-out',
        stock: 0,
        createdAt: day(5),
      });
      await createProduct(db.prisma, category.id, { slug: 'plain', createdAt: day(4) });
      await createProduct(db.prisma, category.id, {
        slug: 'on-sale',
        priceEgp: 100,
        compareAtPriceEgp: 200,
        createdAt: day(1),
      });

      const featured = ProductPageSchema.parse(
        (await request(server()).get('/products').expect(200)).body,
      );
      const newest = ProductPageSchema.parse(
        (await request(server()).get('/products?sort=newest').expect(200)).body,
      );

      expect(featured.items.map(({ slug }) => slug)).toEqual(['on-sale', 'plain', 'sold-out']);
      expect(featured.items[0]).toMatchObject({ discountPercent: 50, stockState: 'in_stock' });
      expect(featured.items[2]).toMatchObject({ stockState: 'out_of_stock' });
      expect(newest.items.map(({ slug }) => slug)).toEqual(['sold-out', 'plain', 'on-sale']);
    });

    it('answers an empty page for an unknown category', async () => {
      const res = await request(server()).get('/products?category=nope').expect(200);

      expect(ProductPageSchema.parse(res.body)).toMatchObject({ items: [], total: 0 });
    });

    it.each([
      ['pageSize=49'],
      ['pageSize=0'],
      ['page=0'],
      ['sort=cheapest'],
      ['maxPrice=-5'],
      ['category=BAD%20KEY'],
    ])('rejects %s with 400', async (query) => {
      const res = await request(server()).get(`/products?${query}`).expect(400);

      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /products/:slug', () => {
    it('returns an active product with its category', async () => {
      const category = await createCategory(db.prisma, { key: 'sports', nameEn: 'Sports' });
      await createProduct(db.prisma, category.id, { slug: 'yoga-mat', stock: 3 });

      const res = await request(server()).get('/products/yoga-mat').expect(200);

      expect(res.headers['cache-control']).toBe(PUBLIC_CACHE);
      expect(ProductDetailSchema.parse(res.body)).toMatchObject({
        slug: 'yoga-mat',
        category: { key: 'sports', nameEn: 'Sports' },
        stockState: 'low_stock',
        stockLeft: 3,
      });
    });

    it('answers 404 for an inactive or unknown product, and 400 for a malformed slug', async () => {
      const category = await createCategory(db.prisma);
      await createProduct(db.prisma, category.id, { slug: 'hidden', active: false });

      const hidden = await request(server()).get('/products/hidden').expect(404);
      await request(server()).get('/products/missing').expect(404);
      const bad = await request(server()).get('/products/Not_A_Slug').expect(400);

      expect(errorCode(hidden.body)).toBe('NOT_FOUND');
      expect(errorCode(bad.body)).toBe('VALIDATION_ERROR');
    });
  });

  describe('admin access', () => {
    it.each([
      ['GET', '/admin/products'],
      ['GET', '/admin/products/clxxxxxxxxxxxxxxxxxxxxxxx'],
      ['POST', '/admin/products'],
      ['PATCH', '/admin/products/clxxxxxxxxxxxxxxxxxxxxxxx'],
      ['POST', '/admin/uploads/product-image'],
    ] as const)('%s %s needs a session (401) and the ADMIN role (403)', async (method, path) => {
      const customer = await signIn('CUSTOMER');
      const call = (cookie?: string) => {
        const req =
          method === 'GET'
            ? request(server()).get(path)
            : request(server())[method === 'POST' ? 'post' : 'patch'](path).set('Origin', ORIGIN);
        return cookie ? req.set('Cookie', cookie) : req;
      };

      const anonymous = await call().expect(401);
      const forbidden = await call(customer).expect(403);

      expect(errorCode(anonymous.body)).toBe('UNAUTHORIZED');
      expect(errorCode(forbidden.body)).toBe('FORBIDDEN');
    });
  });

  describe('admin product CRUD', () => {
    const body = {
      nameAr: 'سجادة يوجا',
      nameEn: 'Yoga Mat',
      descriptionAr: 'سجادة مريحة',
      descriptionEn: 'A comfortable mat',
      categoryKey: 'sports',
      priceEgp: 450,
      compareAtPriceEgp: 600,
      stock: 12,
      imageUrl: '/uploads/products/mat.png',
    };

    it('creates a product with a unique slug, a search text and a pending embedding', async () => {
      await createCategory(db.prisma, { key: 'sports' });
      const cookie = await signIn('ADMIN');

      const first = await admin.post('/admin/products', cookie).send(body).expect(201);
      const second = await admin.post('/admin/products', cookie).send(body).expect(201);

      const a = AdminProductSchema.parse(first.body);
      const b = AdminProductSchema.parse(second.body);
      expect(a).toMatchObject({ slug: 'yoga-mat', active: true, embeddingStatus: 'PENDING' });
      expect(b.slug).toBe('yoga-mat-2');
      const stored = await db.prisma.product.findUniqueOrThrow({ where: { id: a.id } });
      expect(stored.searchText).toContain('yoga mat');
      expect(stored.searchText).toContain('سجاده يوجا');
      expect(indexer.productChanged).toHaveBeenCalledWith(a.id);
      expect(indexer.productChanged).toHaveBeenCalledTimes(2);
    });

    it('rejects an invalid product with 400 and field details', async () => {
      await createCategory(db.prisma, { key: 'sports' });
      const cookie = await signIn('ADMIN');

      const prices = await admin
        .post('/admin/products', cookie)
        .send({ ...body, compareAtPriceEgp: 400 })
        .expect(400);
      const category = await admin
        .post('/admin/products', cookie)
        .send({ ...body, categoryKey: 'nope' })
        .expect(400);
      await admin.post('/admin/products', cookie).send({ nameEn: 'x' }).expect(400);

      expect(ApiErrorSchema.parse(prices.body).error.details).toContainEqual({
        path: 'compareAtPriceEgp',
        message: 'compareAtMustExceedPrice',
      });
      expect(errorCode(category.body)).toBe('VALIDATION_ERROR');
      expect(indexer.productChanged).not.toHaveBeenCalled();
    });

    it('updates fields, keeps the slug, rebuilds the search text and re-queues indexing', async () => {
      const sports = await createCategory(db.prisma, { key: 'sports' });
      await createCategory(db.prisma, { key: 'home' });
      const product = await createProduct(db.prisma, sports.id, {
        slug: 'old-mat',
        priceEgp: 300,
        compareAtPriceEgp: 400,
      });
      await db.prisma.product.update({
        where: { id: product.id },
        data: { embeddingStatus: 'INDEXED' },
      });
      const cookie = await signIn('ADMIN');

      const res = await admin
        .patch(`/admin/products/${product.id}`, cookie)
        .send({ nameEn: 'Travel Mat', categoryKey: 'home', active: false })
        .expect(200);

      expect(AdminProductSchema.parse(res.body)).toMatchObject({
        slug: 'old-mat',
        nameEn: 'Travel Mat',
        categoryKey: 'home',
        active: false,
        embeddingStatus: 'PENDING',
      });
      const stored = await db.prisma.product.findUniqueOrThrow({ where: { id: product.id } });
      expect(stored.searchText).toContain('travel mat');
      expect(indexer.productChanged).toHaveBeenCalledWith(product.id);
      await request(server()).get('/products/old-mat').expect(404);
    });

    it('checks the merged prices, an empty update, and unknown or malformed ids', async () => {
      const category = await createCategory(db.prisma);
      const product = await createProduct(db.prisma, category.id, {
        priceEgp: 300,
        compareAtPriceEgp: 400,
      });
      const cookie = await signIn('ADMIN');

      const prices = await admin
        .patch(`/admin/products/${product.id}`, cookie)
        .send({ priceEgp: 500 })
        .expect(400);
      await admin.patch(`/admin/products/${product.id}`, cookie).send({}).expect(400);
      const missing = await admin
        .patch('/admin/products/clxxxxxxxxxxxxxxxxxxxxxxx', cookie)
        .send({ stock: 1 })
        .expect(404);
      await admin.patch('/admin/products/NOT-AN-ID', cookie).send({ stock: 1 }).expect(400);

      expect(ApiErrorSchema.parse(prices.body).error.details).toContainEqual({
        path: 'compareAtPriceEgp',
        message: 'compareAtMustExceedPrice',
      });
      expect(errorCode(missing.body)).toBe('NOT_FOUND');
    });

    it('reads one product, inactive ones too, for the edit form', async () => {
      const category = await createCategory(db.prisma, { key: 'sports' });
      const product = await createProduct(db.prisma, category.id, {
        slug: 'hidden-mat',
        active: false,
      });
      const cookie = await signIn('ADMIN');

      const res = await admin.get(`/admin/products/${product.id}`, cookie).expect(200);
      const missing = await admin
        .get('/admin/products/clxxxxxxxxxxxxxxxxxxxxxxx', cookie)
        .expect(404);
      await admin.get('/admin/products/NOT-AN-ID', cookie).expect(400);

      expect(AdminProductSchema.parse(res.body)).toMatchObject({
        id: product.id,
        slug: 'hidden-mat',
        categoryKey: 'sports',
        active: false,
      });
      expect(errorCode(missing.body)).toBe('NOT_FOUND');
    });

    it('lists every product, inactive ones too, and searches by name or slug', async () => {
      const category = await createCategory(db.prisma);
      await createProduct(db.prisma, category.id, { nameEn: 'Yoga Mat', slug: 'yoga-mat' });
      await createProduct(db.prisma, category.id, {
        nameEn: 'Desk Lamp',
        slug: 'desk-lamp',
        active: false,
      });
      const cookie = await signIn('ADMIN');

      const all = AdminProductPageSchema.parse(
        (await admin.get('/admin/products', cookie).expect(200)).body,
      );
      const byName = AdminProductPageSchema.parse(
        (await admin.get('/admin/products?query=LAMP', cookie).expect(200)).body,
      );
      const bySlug = AdminProductPageSchema.parse(
        (await admin.get('/admin/products?query=yoga-mat', cookie).expect(200)).body,
      );

      expect(all.total).toBe(2);
      expect(byName.items.map(({ slug }) => slug)).toEqual(['desk-lamp']);
      expect(bySlug.items.map(({ slug }) => slug)).toEqual(['yoga-mat']);
      await admin.get('/admin/products?page=0', cookie).expect(400);
    });
  });

  describe('POST /admin/uploads/product-image', () => {
    it.each([
      ['a.jpg', JPEG_BYTES, 'jpg'],
      ['a.png', PNG_BYTES, 'png'],
      ['a.webp', WEBP_BYTES, 'webp'],
    ])('stores %s under a random name', async (name, bytes, extension) => {
      const cookie = await signIn('ADMIN');

      const res = await admin
        .post('/admin/uploads/product-image', cookie)
        .attach('file', bytes, name)
        .expect(201);

      const { url } = UploadedImageSchema.parse(res.body);
      expect(url).toMatch(/^\/uploads\/products\/[0-9a-f-]{36}\.(jpg|png|webp)$/);
      expect(url.endsWith(`.${extension}`)).toBe(true);
      const stored = join(uploadsDir, url.replace('/uploads/', ''));
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the test's temp upload dir
      expect(existsSync(stored)).toBe(true);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the test's temp upload dir
      expect(await readFile(stored)).toEqual(bytes);
    });

    it('rejects a PDF named .jpg with 415', async () => {
      const cookie = await signIn('ADMIN');

      const res = await admin
        .post('/admin/uploads/product-image', cookie)
        .attach('file', PDF_BYTES, { filename: 'photo.jpg', contentType: 'image/jpeg' })
        .expect(415);

      expect(errorCode(res.body)).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('rejects a file over 2 MB with 413', async () => {
      const cookie = await signIn('ADMIN');
      const big = Buffer.concat([PNG_BYTES, Buffer.alloc(PRODUCT_IMAGE_MAX_BYTES)]);

      const res = await admin
        .post('/admin/uploads/product-image', cookie)
        .attach('file', big, 'big.png')
        .expect(413);

      expect(errorCode(res.body)).toBe('FILE_TOO_LARGE');
    });

    it('answers 400 when no file is sent', async () => {
      const cookie = await signIn('ADMIN');

      const res = await admin.post('/admin/uploads/product-image', cookie).expect(400);

      expect(errorCode(res.body)).toBe('VALIDATION_ERROR');
    });
  });

  describe('API docs', () => {
    it('lists every catalog endpoint in /docs', async () => {
      const res = await request(server()).get('/docs-json').expect(200);
      const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);

      expect(paths).toEqual(
        expect.arrayContaining([
          '/categories',
          '/products',
          '/products/{slug}',
          '/admin/products',
          '/admin/products/{id}',
          '/admin/uploads/product-image',
        ]),
      );
    });
  });
});
