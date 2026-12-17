// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, type Cart, CART_MAX_LINES, CartSchema, ErrorCode } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { CartCookies } from '../../src/cart/cart-cookies';
import { CART_WRITE_RATE_LIMIT } from '../../src/cart/cart.controller';
import { PRODUCT_INDEXER, type ProductIndexer } from '../../src/catalog/product-indexer';
import { AppConfigService } from '../../src/config/app-config.service';
import { CookieJar, setCookies } from '../auth/cookies';
import { useTestDatabase } from '../db';
import { addCartItem, createCart, createCategory, createProduct, createUser } from '../factories';

import type { Env } from '../../src/config/env.schema';
import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
const CSRF = ['X-Requested-With', 'dukkan'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

describe('Cart (integration)', () => {
  const db = useTestDatabase();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const indexer: ProductIndexer = {
      productChanged: () => Promise.resolve(),
      reindexStale: () => Promise.resolve(0),
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PRODUCT_INDEXER)
      .useValue(indexer)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function product(overrides: Parameters<typeof createProduct>[2] = {}) {
    const category = await createCategory(db.prisma);
    return createProduct(db.prisma, category.id, overrides);
  }

  /** A request from the shop's own pages: allowed origin, CSRF header and the jar's cookies. */
  function send(jar: CookieJar, method: 'post' | 'patch' | 'delete', path: string) {
    const agent = request(server());
    const req =
      method === 'post'
        ? agent.post(path)
        : method === 'patch'
          ? agent.patch(path)
          : agent.delete(path);
    return req
      .set('Origin', ORIGIN)
      .set(...CSRF)
      .set('Cookie', jar.header());
  }

  async function view(jar: CookieJar): Promise<Cart> {
    const res = await request(server()).get('/cart').set('Cookie', jar.header()).expect(200);
    jar.store(res);
    return CartSchema.parse(res.body);
  }

  async function add(jar: CookieJar, productId: string, quantity = 1): Promise<Cart> {
    const res = await send(jar, 'post', '/cart/items').send({ productId, quantity }).expect(200);
    jar.store(res);
    return CartSchema.parse(res.body);
  }

  async function login(jar: CookieJar, email: string) {
    const res = await request(server())
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .set('Cookie', jar.header())
      .send({ email, password: PASSWORD })
      .expect(200);
    jar.store(res);
    return res;
  }

  function errorOf(body: unknown) {
    return ApiErrorSchema.parse(body).error;
  }

  describe('as a guest', () => {
    it('starts empty and sets no cookie until the first write', async () => {
      const res = await request(server()).get('/cart').expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(CartSchema.parse(res.body)).toEqual({ items: [], subtotalEgp: 0, itemCount: 0 });
      expect(setCookies(res).has('dk_cart')).toBe(false);
    });

    it('creates the cart on the first add and remembers it in a safe cookie', async () => {
      const mat = await product({ priceEgp: 450, compareAtPriceEgp: 500, stock: 4 });
      const res = await send(new CookieJar(), 'post', '/cart/items')
        .send({ productId: mat.id, quantity: 2 })
        .expect(200);

      const cookie = setCookies(res).get('dk_cart');
      expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(cookie?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/',
        'max-age': String((30 * DAY_MS) / 1000),
      });
      expect(cookie?.attributes).not.toHaveProperty('secure');
      expect(CartSchema.parse(res.body)).toEqual({
        items: [
          {
            productId: mat.id,
            slug: mat.slug,
            nameAr: mat.nameAr,
            nameEn: mat.nameEn,
            imageUrl: mat.imageUrl,
            unitPriceEgp: 450,
            compareAtPriceEgp: 500,
            quantity: 2,
            stock: 4,
            lineTotalEgp: 900,
            available: true,
          },
        ],
        subtotalEgp: 900,
        itemCount: 2,
      });
    });

    it('adds, changes, removes and clears lines in the same cart', async () => {
      const a = await product({ priceEgp: 100, stock: 20 });
      const b = await product({ priceEgp: 30, stock: 2 });
      const jar = new CookieJar();

      await add(jar, a.id, 3);
      const cartId = jar.get('dk_cart');
      await add(jar, a.id, 9);
      let cart = await add(jar, b.id, 5);
      expect(jar.get('dk_cart')).toBe(cartId);
      expect(cart.items.map((item) => [item.productId, item.quantity])).toEqual([
        [a.id, 10],
        [b.id, 2],
      ]);
      expect(cart.subtotalEgp).toBe(1060);

      let res = await send(jar, 'patch', `/cart/items/${a.id}`).send({ quantity: 4 }).expect(200);
      expect(CartSchema.parse(res.body).items[0]?.quantity).toBe(4);

      res = await send(jar, 'patch', `/cart/items/${b.id}`).send({ quantity: 0 }).expect(200);
      expect(CartSchema.parse(res.body).items).toHaveLength(1);

      res = await send(jar, 'delete', `/cart/items/${a.id}`).expect(200);
      expect(CartSchema.parse(res.body).items).toEqual([]);
      await send(jar, 'delete', `/cart/items/${a.id}`).expect(200);

      await add(jar, b.id);
      res = await send(jar, 'delete', '/cart').expect(200);
      expect(CartSchema.parse(res.body).itemCount).toBe(0);
      cart = await view(jar);
      expect(cart.items).toEqual([]);
    });

    it('cannot reach another cart: a made-up or expired cookie is cleared', async () => {
      const mat = await product();
      const expired = await createCart(db.prisma, {
        updatedAt: new Date(Date.now() - 31 * DAY_MS),
      });
      await addCartItem(db.prisma, expired.id, mat.id, 2);

      for (const id of ['made-up-cart-id', expired.id]) {
        const res = await request(server()).get('/cart').set('Cookie', `dk_cart=${id}`).expect(200);
        expect(CartSchema.parse(res.body).items).toEqual([]);
        expect(setCookies(res).get('dk_cart')?.attributes.expires).toBe(
          'Thu, 01 Jan 1970 00:00:00 GMT',
        );
      }

      const res = await send(new CookieJar().set('dk_cart', expired.id), 'post', '/cart/items')
        .send({ productId: mat.id, quantity: 1 })
        .expect(200);
      expect(setCookies(res).get('dk_cart')?.value).not.toBe(expired.id);
      expect(CartSchema.parse(res.body).itemCount).toBe(1);
    });

    it("keeps one guest's cart away from another guest", async () => {
      const mat = await product();
      const first = new CookieJar();
      await add(first, mat.id, 3);

      const second = new CookieJar();
      await add(second, mat.id, 1);

      expect((await view(first)).itemCount).toBe(3);
      expect((await view(second)).itemCount).toBe(1);
      expect(first.get('dk_cart')).not.toBe(second.get('dk_cart'));
    });

    it('cannot be reached through an account cart id', async () => {
      const mat = await product();
      const user = await createUser(db.prisma, { passwordHash });
      const owned = await createCart(db.prisma, { userId: user.id });
      await addCartItem(db.prisma, owned.id, mat.id, 4);

      const res = await request(server())
        .get('/cart')
        .set('Cookie', `dk_cart=${owned.id}`)
        .expect(200);
      expect(CartSchema.parse(res.body).items).toEqual([]);
    });
  });

  describe('signed in', () => {
    it('keeps the cart on the account, with no cart cookie', async () => {
      const mat = await product({ stock: 5 });
      const user = await createUser(db.prisma, { passwordHash });
      const jar = new CookieJar();
      await login(jar, user.email);

      const cart = await add(jar, mat.id, 2);

      expect(cart.itemCount).toBe(2);
      expect(jar.get('dk_cart')).toBeUndefined();
      const stored = await db.prisma.cart.findUnique({
        where: { userId: user.id },
        include: { items: true },
      });
      expect(stored?.items).toEqual([expect.objectContaining({ productId: mat.id, quantity: 2 })]);

      const fresh = new CookieJar();
      await login(fresh, user.email);
      expect((await view(fresh)).itemCount).toBe(2);
    });

    it('merges the guest cart on login and clears the guest cookie', async () => {
      const shared = await product({ stock: 6 });
      const guestOnly = await product();
      const user = await createUser(db.prisma, { passwordHash });
      const owned = await createCart(db.prisma, { userId: user.id });
      await addCartItem(db.prisma, owned.id, shared.id, 4);

      const jar = new CookieJar();
      await add(jar, shared.id, 5);
      await add(jar, guestOnly.id, 2);
      const guestId = jar.get('dk_cart') ?? '';

      const res = await login(jar, user.email);

      expect(setCookies(res).get('dk_cart')?.attributes.expires).toBe(
        'Thu, 01 Jan 1970 00:00:00 GMT',
      );
      const cart = await view(jar);
      expect(cart.items.map((item) => [item.productId, item.quantity])).toEqual([
        [shared.id, 6],
        [guestOnly.id, 2],
      ]);
      await expect(db.prisma.cart.findUnique({ where: { id: guestId } })).resolves.toBeNull();
    });

    it('moves the guest cart into a new account on signup', async () => {
      const mat = await product();
      const jar = new CookieJar();
      await add(jar, mat.id, 3);

      const res = await request(server())
        .post('/auth/signup')
        .set('Origin', ORIGIN)
        .set('Cookie', jar.header())
        .send({ name: 'Mona', email: 'mona@example.com', password: PASSWORD })
        .expect(201);
      jar.store(res);

      expect(jar.get('dk_cart')).toBeUndefined();
      expect((await view(jar)).itemCount).toBe(3);
    });

    it('ignores a guest cookie while signed in', async () => {
      const mat = await product();
      const guest = new CookieJar();
      await add(guest, mat.id, 2);
      const user = await createUser(db.prisma, { passwordHash });
      const jar = new CookieJar();
      await login(jar, user.email);
      jar.set('dk_cart', guest.get('dk_cart') ?? '');

      expect((await view(jar)).items).toEqual([]);
    });
  });

  describe('prices and availability', () => {
    it('shows current prices and keeps hidden or sold-out lines out of the subtotal', async () => {
      const kept = await product({ priceEgp: 100 });
      const hidden = await product({ priceEgp: 200 });
      const soldOut = await product({ priceEgp: 300 });
      const jar = new CookieJar();
      await add(jar, kept.id);
      await add(jar, hidden.id);
      await add(jar, soldOut.id);

      await db.prisma.product.update({ where: { id: kept.id }, data: { priceEgp: 120 } });
      await db.prisma.product.update({ where: { id: hidden.id }, data: { active: false } });
      await db.prisma.product.update({ where: { id: soldOut.id }, data: { stock: 0 } });

      const cart = await view(jar);
      expect(cart.items.map((item) => [item.unitPriceEgp, item.available])).toEqual([
        [120, true],
        [200, false],
        [300, false],
      ]);
      expect(cart.subtotalEgp).toBe(120);
      expect(cart.itemCount).toBe(3);
    });

    it('caps the published stock at 10', async () => {
      const mat = await product({ stock: 250 });
      const cart = await add(new CookieJar(), mat.id);
      expect(cart.items[0]?.stock).toBe(10);
    });
  });

  describe('errors', () => {
    it('answers 429 after 120 cart writes in a minute from one shopper', async () => {
      const jar = new CookieJar();
      for (let i = 0; i < CART_WRITE_RATE_LIMIT.limit; i += 1) {
        await send(jar, 'delete', '/cart').expect(200);
      }
      const res = await send(jar, 'delete', '/cart').expect(429);
      expect(errorOf(res.body).code).toBe(ErrorCode.RATE_LIMITED);
      // Reading the cart is never limited.
      await request(server()).get('/cart').set('Cookie', jar.header()).expect(200);
    });

    it('refuses writes without the CSRF header or from another origin', async () => {
      const mat = await product();
      let res = await request(server())
        .post('/cart/items')
        .set('Origin', ORIGIN)
        .send({ productId: mat.id, quantity: 1 })
        .expect(403);
      expect(errorOf(res.body).code).toBe(ErrorCode.FORBIDDEN);

      res = await request(server())
        .post('/cart/items')
        .set('Origin', 'https://evil.example')
        .set(...CSRF)
        .send({ productId: mat.id, quantity: 1 })
        .expect(403);
      expect(errorOf(res.body).code).toBe(ErrorCode.FORBIDDEN);
      await expect(db.prisma.cart.count()).resolves.toBe(0);
    });

    it.each([
      { productId: 'x', quantity: 1 },
      { quantity: 1 },
      { productId: 'a'.repeat(25), quantity: 0 },
      { productId: 'a'.repeat(25), quantity: 11 },
      { productId: 'a'.repeat(25), quantity: 1.5 },
    ])('rejects the body %p with VALIDATION_ERROR', async (body) => {
      const res = await send(new CookieJar(), 'post', '/cart/items').send(body).expect(400);
      expect(errorOf(res.body).code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('rejects a bad quantity on update', async () => {
      const mat = await product();
      const jar = new CookieJar();
      await add(jar, mat.id);
      const res = await send(jar, 'patch', `/cart/items/${mat.id}`)
        .send({ quantity: 11 })
        .expect(400);
      expect(errorOf(res.body).code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('answers PRODUCT_NOT_FOUND for unknown, hidden or absent products', async () => {
      const hidden = await product({ active: false });
      const other = await product();
      const jar = new CookieJar();

      let res = await send(jar, 'post', '/cart/items')
        .send({ productId: 'z'.repeat(25), quantity: 1 })
        .expect(404);
      expect(errorOf(res.body).code).toBe(ErrorCode.PRODUCT_NOT_FOUND);

      res = await send(jar, 'post', '/cart/items')
        .send({ productId: hidden.id, quantity: 1 })
        .expect(404);
      expect(errorOf(res.body).code).toBe(ErrorCode.PRODUCT_NOT_FOUND);

      res = await send(jar, 'patch', `/cart/items/${other.id}`).send({ quantity: 1 }).expect(404);
      expect(errorOf(res.body).code).toBe(ErrorCode.PRODUCT_NOT_FOUND);
    });

    it('answers OUT_OF_STOCK for a sold-out product', async () => {
      const soldOut = await product({ stock: 0 });
      const res = await send(new CookieJar(), 'post', '/cart/items')
        .send({ productId: soldOut.id, quantity: 1 })
        .expect(409);
      expect(errorOf(res.body).code).toBe(ErrorCode.OUT_OF_STOCK);
    });

    it('answers CART_FULL for a 31st product', async () => {
      const category = await createCategory(db.prisma);
      const products = await Promise.all(
        Array.from({ length: CART_MAX_LINES + 1 }, () => createProduct(db.prisma, category.id)),
      );
      const cart = await createCart(db.prisma);
      for (const p of products.slice(0, CART_MAX_LINES))
        await addCartItem(db.prisma, cart.id, p.id);
      const jar = new CookieJar().set('dk_cart', cart.id);

      const res = await send(jar, 'post', '/cart/items')
        .send({ productId: products.at(-1)?.id, quantity: 1 })
        .expect(409);
      expect(errorOf(res.body).code).toBe(ErrorCode.CART_FULL);

      await add(jar, products.at(0)?.id ?? '', 1);
    });
  });

  it('marks the cart cookie Secure under the production config', async () => {
    const mat = await product();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PRODUCT_INDEXER)
      .useValue({
        productChanged: () => Promise.resolve(),
        reindexStale: () => Promise.resolve(0),
      } satisfies ProductIndexer)
      .overrideProvider(CartCookies)
      .useFactory({
        inject: [AppConfigService],
        factory: (config: AppConfigService) => {
          const production = Object.create(config) as AppConfigService;
          production.get = <K extends keyof Env>(key: K): Env[K] =>
            key === 'NODE_ENV' ? ('production' as Env[K]) : config.get(key);
          return new CartCookies(production);
        },
      })
      .compile();
    const prodApp = moduleRef.createNestApplication();
    configureApp(prodApp);
    await prodApp.init();
    try {
      const res = await request(prodApp.getHttpServer() as App)
        .post('/cart/items')
        .set('Origin', ORIGIN)
        .set(...CSRF)
        .send({ productId: mat.id, quantity: 1 })
        .expect(200);
      expect(setCookies(res).get('dk_cart')?.attributes).toMatchObject({
        secure: true,
        httponly: true,
        samesite: 'Lax',
      });
    } finally {
      await prodApp.close();
    }
  });

  it('documents the cart endpoints in Swagger', async () => {
    const res = await request(server()).get('/docs-json').expect(200);
    const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);
    expect(paths).toEqual(
      expect.arrayContaining(['/cart', '/cart/items', '/cart/items/{productId}']),
    );
  });
});
