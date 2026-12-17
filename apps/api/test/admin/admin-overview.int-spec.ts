// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ACCESS_TOKEN_COOKIE, AdminOverviewSchema } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { PRODUCT_INDEXER, type ProductIndexer } from '../../src/catalog/product-indexer';
import { Clock } from '../../src/common/time/clock';
import { storeDayOf } from '../../src/common/time/store-day';
import { searchQueryHash } from '../../src/search/search-log';
import { useTestDatabase } from '../db';
import { createAdmin, createCategory, createOrder, createProduct, createUser } from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

/** A fixed "now": 10:00 UTC is noon in Cairo, so the store day is Dec 16 22:00Z → Dec 17 22:00Z. */
const NOW = new Date('2026-12-17T10:00:00Z');
const at = (iso: string) => new Date(iso);

describe('GET /admin/overview (integration)', () => {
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
      .overrideProvider(Clock)
      .useValue({ now: () => NOW })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function cookieOf(user: User): string {
    const token = app.get(TokenService).signAccessToken({ userId: user.id, role: user.role });
    return `${ACCESS_TOKEN_COOKIE}=${token}`;
  }

  /** Seeds a store whose "today" (Cairo) has a known set of orders, chats and searches. */
  async function seedStore() {
    const category = await createCategory(db.prisma);
    const product = (stock: number, active = true) =>
      createProduct(db.prisma, category.id, { stock, active, priceEgp: 500 });
    const lamp = await product(20);
    await product(3); // low
    await product(0); // out of stock: low too
    await product(1, false); // hidden from the store: not counted
    const shopper = await createUser(db.prisma);
    const order = (createdAt: string, status: 'NEW' | 'SHIPPED' | 'CANCELLED', quantity = 1) =>
      createOrder(db.prisma, shopper.id, [{ product: lamp, quantity }], {
        createdAt: at(createdAt),
        status,
        paymentStatus: 'PAID',
      });
    // 21:30Z on Dec 16 is 23:30 in Cairo: yesterday.
    await order('2026-12-16T21:30:00Z', 'NEW', 4);
    // 23:30Z on Dec 16 is 01:30 on Dec 17 in Cairo: today.
    const early = await order('2026-12-16T23:30:00Z', 'SHIPPED', 2);
    const cancelled = await order('2026-12-17T08:00:00Z', 'CANCELLED', 1);
    const latest = await order('2026-12-17T09:00:00Z', 'NEW', 3);

    const conversation = await db.prisma.assistantConversation.create({ data: {} });
    const message = (role: 'USER' | 'ASSISTANT', createdAt: string) =>
      db.prisma.assistantMessage.create({
        data: { conversationId: conversation.id, role, content: 'hi', createdAt: at(createdAt) },
      });
    await message('USER', '2026-12-16T21:00:00Z'); // yesterday
    await message('USER', '2026-12-17T07:00:00Z');
    await message('ASSISTANT', '2026-12-17T07:00:01Z'); // replies are not counted
    await message('USER', '2026-12-17T07:05:00Z');

    const search = (createdAt: string) =>
      db.prisma.searchLog.create({
        data: { queryHash: searchQueryHash('lamp'), resultCount: 1, createdAt: at(createdAt) },
      });
    await search('2026-12-16T20:00:00Z'); // yesterday
    await search('2026-12-16T22:00:00Z'); // Cairo midnight: today
    await search('2026-12-17T09:30:00Z');
    await search('2026-12-17T22:00:00Z'); // tomorrow in Cairo

    return { early, cancelled, latest };
  }

  it("counts today's numbers in Cairo time and lists the newest orders", async () => {
    expect(storeDayOf(NOW).start).toEqual(at('2026-12-16T22:00:00Z'));
    const { early, cancelled, latest } = await seedStore();
    const admin = cookieOf(await createAdmin(db.prisma));

    const res = await request(server())
      .get('/admin/overview')
      .set('Cookie', admin)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const overview = AdminOverviewSchema.parse(res.body);

    expect(overview).toMatchObject({
      // early (2 × 500) + latest (3 × 500); the cancelled one and yesterday's are left out.
      salesTodayEgp: 2500,
      ordersToday: 3,
      ordersNew: 2,
      productsLowStock: 2,
      assistantMessagesToday: 2,
      searchesToday: 2,
    });
    expect(overview.recentOrders.map((order) => order.id).slice(0, 3)).toEqual([
      latest.id,
      cancelled.id,
      early.id,
    ]);
    expect(overview.recentOrders).toHaveLength(4);
    expect(overview.recentOrders[0]).not.toHaveProperty('phone');
  });

  it('is all zeros for an empty store', async () => {
    const admin = cookieOf(await createAdmin(db.prisma));
    const res = await request(server()).get('/admin/overview').set('Cookie', admin).expect(200);
    expect(AdminOverviewSchema.parse(res.body)).toEqual({
      salesTodayEgp: 0,
      ordersToday: 0,
      ordersNew: 0,
      productsLowStock: 0,
      assistantMessagesToday: 0,
      searchesToday: 0,
      recentOrders: [],
    });
  });

  it('is for admins only: 403 for customers, 401 for visitors', async () => {
    const customer = cookieOf(await createUser(db.prisma));
    await request(server()).get('/admin/overview').set('Cookie', customer).expect(403);
    await request(server()).get('/admin/overview').expect(401);
  });
});
