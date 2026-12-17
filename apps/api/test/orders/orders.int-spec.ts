// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { randomUUID } from 'node:crypto';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  ACCESS_TOKEN_COOKIE,
  AdminOrderPageSchema,
  AdminOrderSummarySchema,
  ApiErrorSchema,
  type CheckoutInput,
  CheckoutResultSchema,
  ErrorCode,
  IDEMPOTENCY_KEY_HEADER,
  OrderDetailSchema,
  OrderPageSchema,
  SHIPPING_FEE_EGP,
  TEST_CARDS,
} from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { PRODUCT_INDEXER, type ProductIndexer } from '../../src/catalog/product-indexer';
import { useTestDatabase } from '../db';
import {
  addCartItem,
  createAdmin,
  createCart,
  createCategory,
  createOrder,
  createProduct,
  createUser,
} from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';

const body = (change: Partial<CheckoutInput['payment']> = {}): CheckoutInput => ({
  shipping: {
    fullName: 'Mahmoud Ahmed',
    phone: '+20 100 123 4567',
    city: 'Cairo',
    addressLine: '12 Tahrir Street, flat 4',
  },
  payment: { cardNumber: TEST_CARDS.approved, expMonth: 12, expYear: 2099, cvc: '123', ...change },
});

describe('Checkout and orders (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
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

  /** The session cookie of a signed-in user (a token signed like at login, without the rate limit). */
  function cookieOf(user: User): string {
    const token = app.get(TokenService).signAccessToken({ userId: user.id, role: user.role });
    return `${ACCESS_TOKEN_COOKIE}=${token}`;
  }

  async function product(overrides: Parameters<typeof createProduct>[2] = {}) {
    const category = await createCategory(db.prisma);
    return createProduct(db.prisma, category.id, overrides);
  }

  /** A customer whose cart holds the given lines. */
  async function shopperWith(lines: { productId: string; quantity: number }[]) {
    const user = await createUser(db.prisma);
    const cart = await createCart(db.prisma, { userId: user.id });
    for (const line of lines) await addCartItem(db.prisma, cart.id, line.productId, line.quantity);
    return { user, cart, cookie: cookieOf(user) };
  }

  function checkout(cookie: string, key: string | null, payload: unknown = body()) {
    const req = request(server()).post('/checkout').set('Origin', ORIGIN).set('Cookie', cookie);
    if (key !== null) req.set(IDEMPOTENCY_KEY_HEADER, key);
    return req.send(payload as object);
  }

  const get = (path: string, cookie: string) => request(server()).get(path).set('Cookie', cookie);
  const patch = (path: string, cookie: string) =>
    request(server()).patch(path).set('Origin', ORIGIN).set('Cookie', cookie);

  function errorOf(res: request.Response) {
    return ApiErrorSchema.parse(res.body).error;
  }

  const stockOf = async (id: string) =>
    (await db.prisma.product.findUniqueOrThrow({ where: { id } })).stock;
  const cartUnits = async (cartId: string) =>
    (await db.prisma.cartItem.findMany({ where: { cartId } })).reduce((n, i) => n + i.quantity, 0);

  describe('POST /checkout', () => {
    it('turns the cart into a paid order with server totals, takes the stock and empties the cart', async () => {
      const mat = await product({ priceEgp: 450, stock: 5 });
      const bottle = await product({ priceEgp: 99, stock: 3 });
      const { user, cart, cookie } = await shopperWith([
        { productId: mat.id, quantity: 2 },
        { productId: bottle.id, quantity: 1 },
      ]);

      const res = await checkout(cookie, randomUUID(), {
        ...body(),
        totalEgp: 1,
        items: [{ productId: mat.id, priceEgp: 1 }],
      }).expect(201);

      const result = CheckoutResultSchema.parse(res.body);
      expect(result).toMatchObject({ status: 'NEW', totalEgp: 999 + SHIPPING_FEE_EGP });
      expect(result.number).toMatch(/^DK-\d{4,}$/);
      expect(await stockOf(mat.id)).toBe(3);
      expect(await stockOf(bottle.id)).toBe(2);
      expect(await cartUnits(cart.id)).toBe(0);

      const order = await db.prisma.order.findUniqueOrThrow({
        where: { id: result.orderId },
        include: { items: true },
      });
      expect(order).toMatchObject({
        userId: user.id,
        status: 'NEW',
        paymentStatus: 'PAID',
        subtotalEgp: 999,
        shippingEgp: SHIPPING_FEE_EGP,
        phone: '01001234567',
        address: '12 Tahrir Street, flat 4',
        cardBrand: 'visa',
        cardLast4: '4242',
      });
      expect(order.paymentRef).toMatch(/^fake_ch_/);
      expect(JSON.stringify(order)).not.toContain(TEST_CARDS.approved);
    });

    it('sells the last unit exactly once when two shoppers race for it', async () => {
      const last = await product({ stock: 1 });
      const a = await shopperWith([{ productId: last.id, quantity: 1 }]);
      const b = await shopperWith([{ productId: last.id, quantity: 1 }]);

      const results = await Promise.all([
        checkout(a.cookie, randomUUID()),
        checkout(b.cookie, randomUUID()),
      ]);

      expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
      const loser = results.find((res) => res.status === 409);
      expect(loser && errorOf(loser)).toMatchObject({
        code: ErrorCode.OUT_OF_STOCK,
        details: [{ path: 'productId', message: last.id }],
      });
      expect(await stockOf(last.id)).toBe(0);
      expect(await db.prisma.order.count()).toBe(1);
    });

    it('creates one order for a retried key, answering the same order again with 200', async () => {
      const mat = await product({ stock: 5 });
      const { cookie } = await shopperWith([{ productId: mat.id, quantity: 2 }]);
      const key = randomUUID();

      const first = await checkout(cookie, key).expect(201);
      const again = await checkout(cookie, key).expect(200);

      expect(again.body).toEqual(first.body);
      expect(await db.prisma.order.count()).toBe(1);
      expect(await stockOf(mat.id)).toBe(3);
    });

    it('creates one order when a double click sends the same key twice at once', async () => {
      const mat = await product({ stock: 5 });
      const { cookie } = await shopperWith([{ productId: mat.id, quantity: 1 }]);
      const key = randomUUID();

      const results = await Promise.all([checkout(cookie, key), checkout(cookie, key)]);

      expect(results.map((res) => res.status).sort()).toEqual([200, 201]);
      expect(results[0].body).toEqual(results[1].body);
      expect(await db.prisma.order.count()).toBe(1);
      expect(await stockOf(mat.id)).toBe(4);
    });

    it('refuses the same key with a different body (422) and changes nothing', async () => {
      const mat = await product({ stock: 5 });
      const { cookie } = await shopperWith([{ productId: mat.id, quantity: 1 }]);
      const key = randomUUID();
      await checkout(cookie, key).expect(201);

      const other = { ...body(), shipping: { ...body().shipping, city: 'Giza' } };
      const res = await checkout(cookie, key, other).expect(422);

      expect(errorOf(res).code).toBe(ErrorCode.IDEMPOTENCY_MISMATCH);
      expect(await db.prisma.order.count()).toBe(1);
    });

    it('writes nothing when the card is declined: no order, stock and cart unchanged', async () => {
      const mat = await product({ stock: 5 });
      const { cart, cookie } = await shopperWith([{ productId: mat.id, quantity: 2 }]);
      const key = randomUUID();

      const res = await checkout(cookie, key, body({ cardNumber: TEST_CARDS.declined })).expect(
        402,
      );

      expect(errorOf(res).code).toBe(ErrorCode.PAYMENT_DECLINED);
      expect(await db.prisma.order.count()).toBe(0);
      expect(await stockOf(mat.id)).toBe(5);
      expect(await cartUnits(cart.id)).toBe(2);

      // The key was not used up: the shopper can retry with the approved card.
      await checkout(cookie, key).expect(201);
    });

    it('keeps the price, name and photo the order was placed with', async () => {
      const mat = await product({ priceEgp: 450, stock: 5 });
      const { cookie } = await shopperWith([{ productId: mat.id, quantity: 1 }]);
      const { orderId } = CheckoutResultSchema.parse(
        (await checkout(cookie, randomUUID()).expect(201)).body,
      );

      await db.prisma.product.update({
        where: { id: mat.id },
        data: { priceEgp: 999, nameEn: 'Renamed mat', imageUrl: '/seed/other.jpg' },
      });

      const detail = OrderDetailSchema.parse((await get(`/orders/${orderId}`, cookie)).body);
      expect(detail.items).toEqual([
        {
          productId: mat.id,
          nameAr: mat.nameAr,
          nameEn: mat.nameEn,
          imageUrl: mat.imageUrl,
          unitPriceEgp: 450,
          quantity: 1,
          lineTotalEgp: 450,
        },
      ]);
      expect(detail.subtotalEgp).toBe(450);
    });

    it('refuses an empty cart (400 CART_EMPTY)', async () => {
      const { cookie } = await shopperWith([]);
      const res = await checkout(cookie, randomUUID()).expect(400);
      expect(errorOf(res).code).toBe(ErrorCode.CART_EMPTY);

      const noCart = cookieOf(await createUser(db.prisma));
      expect(errorOf(await checkout(noCart, randomUUID()).expect(400)).code).toBe(
        ErrorCode.CART_EMPTY,
      );
    });

    it('refuses a cart with a product taken off sale (409 CART_CHANGED)', async () => {
      const hidden = await product({ stock: 5, active: false });
      const fine = await product({ stock: 5 });
      const { cookie } = await shopperWith([
        { productId: hidden.id, quantity: 1 },
        { productId: fine.id, quantity: 1 },
      ]);

      const res = await checkout(cookie, randomUUID()).expect(409);

      expect(errorOf(res)).toMatchObject({
        code: ErrorCode.CART_CHANGED,
        details: [{ path: 'productId', message: hidden.id }],
      });
      expect(await stockOf(fine.id)).toBe(5);
    });

    it('takes nothing when one line is short (409 OUT_OF_STOCK)', async () => {
      const plenty = await product({ stock: 5 });
      const scarce = await product({ stock: 1 });
      const { cookie } = await shopperWith([
        { productId: plenty.id, quantity: 2 },
        { productId: scarce.id, quantity: 2 },
      ]);

      const res = await checkout(cookie, randomUUID()).expect(409);

      expect(errorOf(res)).toMatchObject({
        code: ErrorCode.OUT_OF_STOCK,
        details: [{ path: 'productId', message: scarce.id }],
      });
      expect(await stockOf(plenty.id)).toBe(5);
      expect(await stockOf(scarce.id)).toBe(1);
    });

    it('needs a UUID Idempotency-Key and a valid body (400)', async () => {
      const mat = await product();
      const { cookie } = await shopperWith([{ productId: mat.id, quantity: 1 }]);

      for (const key of [null, 'retry-1']) {
        const res = await checkout(cookie, key).expect(400);
        expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_ERROR);
      }
      const bad = { ...body(), shipping: { ...body().shipping, phone: '123' } };
      expect(errorOf(await checkout(cookie, randomUUID(), bad).expect(400)).code).toBe(
        ErrorCode.VALIDATION_ERROR,
      );
      expect(await db.prisma.order.count()).toBe(0);
    });

    it('needs a signed-in customer: 401 for visitors, 403 for admins', async () => {
      await request(server())
        .post('/checkout')
        .set('Origin', ORIGIN)
        .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
        .send(body())
        .expect(401);
      const admin = cookieOf(await createAdmin(db.prisma));
      await checkout(admin, randomUUID()).expect(403);
    });

    it('refuses a cross-site request (403)', async () => {
      const { cookie } = await shopperWith([]);
      await request(server())
        .post('/checkout')
        .set('Origin', 'https://evil.example')
        .set('Cookie', cookie)
        .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
        .send(body())
        .expect(403);
    });

    it('allows 10 checkouts a minute per shopper (429 after)', async () => {
      const { cookie } = await shopperWith([]);
      for (let i = 0; i < 10; i += 1) await checkout(cookie, randomUUID()).expect(400);

      const res = await checkout(cookie, randomUUID()).expect(429);
      expect(errorOf(res).code).toBe(ErrorCode.RATE_LIMITED);

      const other = await shopperWith([]);
      await checkout(other.cookie, randomUUID()).expect(400);
    });
  });

  describe('GET /orders', () => {
    it("lists only the shopper's own orders, newest first", async () => {
      const mat = await product();
      const me = await createUser(db.prisma);
      const someoneElse = await createUser(db.prisma);
      const older = await createOrder(db.prisma, me.id, [{ product: mat, quantity: 2 }], {
        createdAt: new Date('2026-12-01T10:00:00Z'),
      });
      const newer = await createOrder(db.prisma, me.id, [{ product: mat, quantity: 1 }], {
        createdAt: new Date('2026-12-10T10:00:00Z'),
      });
      await createOrder(db.prisma, someoneElse.id, [{ product: mat, quantity: 1 }]);

      const res = await get('/orders', cookieOf(me)).expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      const page = OrderPageSchema.parse(res.body);
      expect(page.items.map((o) => [o.id, o.itemCount])).toEqual([
        [newer.id, 1],
        [older.id, 2],
      ]);
      expect(page).toMatchObject({ page: 1, total: 2, totalPages: 1 });
    });

    it('404s another shopper’s order and an unknown one', async () => {
      const mat = await product();
      const owner = await createUser(db.prisma);
      const order = await createOrder(db.prisma, owner.id, [{ product: mat, quantity: 1 }]);
      const stranger = cookieOf(await createUser(db.prisma));

      await get(`/orders/${order.id}`, cookieOf(owner)).expect(200);
      const res = await get(`/orders/${order.id}`, stranger).expect(404);
      expect(errorOf(res).code).toBe(ErrorCode.ORDER_NOT_FOUND);
      await get('/orders/zzzzzzzzzzzzzzzzzzzzzzzz', stranger).expect(404);
      await get('/orders/NOT-AN-ID', stranger).expect(400);
    });

    it('needs a signed-in customer: 401 for visitors, 403 for admins', async () => {
      await request(server()).get('/orders').expect(401);
      await get('/orders', cookieOf(await createAdmin(db.prisma))).expect(403);
    });
  });

  describe('admin orders', () => {
    async function placedOrder(quantity = 2, status: 'NEW' | 'SHIPPED' = 'NEW') {
      const mat = await product({ stock: 3 });
      const customer = await createUser(db.prisma);
      const order = await createOrder(db.prisma, customer.id, [{ product: mat, quantity }], {
        status,
        paymentStatus: 'PAID',
      });
      return { mat, order };
    }

    it('lists every order, filtered by status, for admins only', async () => {
      await placedOrder(1, 'NEW');
      const { order: shipped } = await placedOrder(1, 'SHIPPED');
      const admin = cookieOf(await createAdmin(db.prisma));

      const all = AdminOrderPageSchema.parse((await get('/admin/orders', admin).expect(200)).body);
      expect(all.total).toBe(2);
      expect(all.items[0]).not.toHaveProperty('phone');

      const only = AdminOrderPageSchema.parse(
        (await get('/admin/orders?status=SHIPPED', admin).expect(200)).body,
      );
      expect(only.items.map((o) => o.id)).toEqual([shipped.id]);
      await get('/admin/orders?status=LOST', admin).expect(400);

      const customer = cookieOf(await createUser(db.prisma));
      await get('/admin/orders', customer).expect(403);
      await request(server()).get('/admin/orders').expect(401);
    });

    it('moves NEW → SHIPPED → DELIVERED, and nothing after', async () => {
      const { order } = await placedOrder();
      const admin = cookieOf(await createAdmin(db.prisma));
      const move = (status: string) =>
        patch(`/admin/orders/${order.id}/status`, admin).send({ status });

      expect(AdminOrderSummarySchema.parse((await move('SHIPPED').expect(200)).body).status).toBe(
        'SHIPPED',
      );
      const refused = await move('CANCELLED').expect(409);
      expect(errorOf(refused).code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
      await move('DELIVERED').expect(200);
      await move('NEW').expect(409);
    });

    it('cancels a NEW order and puts its units back in stock', async () => {
      const { mat, order } = await placedOrder(2);
      const admin = cookieOf(await createAdmin(db.prisma));

      await patch(`/admin/orders/${order.id}/status`, admin)
        .send({ status: 'CANCELLED' })
        .expect(200);

      expect(await stockOf(mat.id)).toBe(5);
      await patch(`/admin/orders/${order.id}/status`, admin)
        .send({ status: 'CANCELLED' })
        .expect(409);
      expect(await stockOf(mat.id)).toBe(5);
    });

    it('restocks once when two admins cancel at the same time', async () => {
      const { mat, order } = await placedOrder(2);
      const admin = cookieOf(await createAdmin(db.prisma));
      const cancel = () =>
        patch(`/admin/orders/${order.id}/status`, admin).send({ status: 'CANCELLED' });

      const results = await Promise.all([cancel(), cancel()]);

      expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(await stockOf(mat.id)).toBe(5);
    });

    it("reads any shopper's order with its lines and address, for admins only", async () => {
      const { mat, order } = await placedOrder(2);
      const admin = cookieOf(await createAdmin(db.prisma));

      const detail = OrderDetailSchema.parse(
        (await get(`/admin/orders/${order.id}`, admin).expect(200)).body,
      );
      expect(detail.shipping.addressLine).toBe(order.address);
      expect(detail.items).toEqual([
        expect.objectContaining({ productId: mat.id, quantity: 2, lineTotalEgp: mat.priceEgp * 2 }),
      ]);

      const missing = await get('/admin/orders/zzzzzzzzzzzzzzzzzzzzzzzz', admin).expect(404);
      expect(errorOf(missing).code).toBe(ErrorCode.ORDER_NOT_FOUND);
      await get(`/admin/orders/${order.id}`, cookieOf(await createUser(db.prisma))).expect(403);
      await request(server()).get(`/admin/orders/${order.id}`).expect(401);
    });

    it('404s an unknown order, 400s a bad status, 403s customers', async () => {
      const { order } = await placedOrder();
      const admin = cookieOf(await createAdmin(db.prisma));

      const res = await patch('/admin/orders/zzzzzzzzzzzzzzzzzzzzzzzz/status', admin)
        .send({ status: 'SHIPPED' })
        .expect(404);
      expect(errorOf(res).code).toBe(ErrorCode.ORDER_NOT_FOUND);
      await patch(`/admin/orders/${order.id}/status`, admin).send({ status: 'LOST' }).expect(400);

      const customer = cookieOf(await createUser(db.prisma));
      await patch(`/admin/orders/${order.id}/status`, customer)
        .send({ status: 'SHIPPED' })
        .expect(403);
    });
  });
});
