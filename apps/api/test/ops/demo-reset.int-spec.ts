// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ACCESS_TOKEN_COOKIE, DemoResetResultSchema } from '@dukkan/shared';

import { DEMO_ORDERS, DEMO_PRODUCTS, DEMO_SHOPPER } from '../../prisma/seed/catalog-data';
import { seedDemo } from '../../prisma/seed/seed-demo';
import { EmbeddingProductIndexer } from '../../src/ai/embedding-product.indexer';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { slugify } from '../../src/common/text/normalize';
import { Clock } from '../../src/common/time/clock';
import { useTestDatabase } from '../db';
import { createAdmin, createCategory, createOrder, createProduct, createUser } from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

const NOW = new Date('2026-12-17T10:00:00Z');
const ORIGIN = 'http://localhost:3000';
const PATH = '/admin/reset-demo';

describe('POST /admin/reset-demo (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const scheduled: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Clock)
      .useValue({ now: () => NOW })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    // Record what the reset schedules for indexing instead of embedding in the background.
    jest
      .spyOn(app.get(EmbeddingProductIndexer), 'productChanged')
      .mockImplementation((id: string) => {
        scheduled.push(id);
        return Promise.resolve();
      });
  });

  beforeEach(() => {
    scheduled.length = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  function cookieOf(user: User): string {
    const token = app.get(TokenService).signAccessToken({ userId: user.id, role: user.role });
    return `${ACCESS_TOKEN_COOKIE}=${token}`;
  }

  const reset = (user: User) =>
    request(server()).post(PATH).set('Origin', ORIGIN).set('Cookie', cookieOf(user));

  const seed = () =>
    seedDemo({
      prisma: db.prisma,
      adminPassword: 'int-test-admin-pw',
      shopperPassword: 'int-test-shopper-pw',
      now: NOW,
    });

  it('answers 401 to a visitor and 403 to a customer', async () => {
    await request(server()).post(PATH).set('Origin', ORIGIN).expect(401);
    const customer = await createUser(db.prisma);
    await reset(customer).expect(403);
  });

  it('restores a modified product, removes a stranger’s order and keeps the samples', async () => {
    await seed();
    const admin = await createAdmin(db.prisma);
    const [grinder, mat] = DEMO_PRODUCTS;
    if (!grinder || !mat) throw new Error('the seed has fewer than 2 products');
    const slug = slugify(grinder.nameEn);
    const seeded = await db.prisma.product.findUniqueOrThrow({ where: { slug } });
    await db.prisma.product.update({
      where: { slug },
      data: { priceEgp: 1, stock: 0, active: false, nameEn: 'Renamed', embeddingStatus: 'INDEXED' },
    });
    // A price-only change does not need a new embedding.
    const second = slugify(mat.nameEn);
    await db.prisma.product.update({
      where: { slug: second },
      data: { priceEgp: 2, embeddingStatus: 'INDEXED' },
    });
    // Something an admin added, and a stranger's order for it.
    const category = await createCategory(db.prisma);
    const added = await createProduct(db.prisma, category.id);
    const stranger = await createUser(db.prisma);
    const strangerOrder = await createOrder(db.prisma, stranger.id, [
      { product: added, quantity: 1 },
    ]);
    // A sample order that an admin moved along gets its seeded status back.
    const shopper = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_SHOPPER.email },
    });
    await db.prisma.order.updateMany({
      where: { userId: shopper.id },
      data: { status: 'CANCELLED' },
    });

    const res = await reset(admin).expect(200);

    expect(DemoResetResultSchema.parse(res.body)).toEqual({
      productsRestored: 2,
      ordersDeleted: 1,
      sampleOrdersSeeded: DEMO_ORDERS.length,
    });
    await expect(db.prisma.product.findUniqueOrThrow({ where: { slug } })).resolves.toMatchObject({
      priceEgp: seeded.priceEgp,
      stock: seeded.stock,
      active: true,
      nameEn: seeded.nameEn,
      embeddingStatus: 'PENDING',
    });
    await expect(
      db.prisma.product.findUniqueOrThrow({ where: { slug: second } }),
    ).resolves.toMatchObject({ embeddingStatus: 'INDEXED' });
    expect(scheduled).toEqual([seeded.id]);

    await expect(
      db.prisma.order.findUnique({ where: { id: strangerOrder.id } }),
    ).resolves.toBeNull();
    const samples = await db.prisma.order.findMany({
      where: { userId: shopper.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(samples.map((o) => o.idempotencyKey).sort()).toEqual(
      DEMO_ORDERS.map((o) => o.idempotencyKey).sort(),
    );
    expect(samples.map((o) => o.status).sort()).toEqual(DEMO_ORDERS.map((o) => o.status).sort());
    // Users and admin-added products are kept.
    await expect(db.prisma.user.findUnique({ where: { id: stranger.id } })).resolves.not.toBeNull();
    await expect(db.prisma.product.findUnique({ where: { id: added.id } })).resolves.not.toBeNull();
  });

  it('re-creates a deleted demo product and changes nothing on a second run', async () => {
    await seed();
    const admin = await createAdmin(db.prisma);
    const lamp = DEMO_PRODUCTS[2];
    if (!lamp) throw new Error('the seed has fewer than 3 products');
    const slug = slugify(lamp.nameEn);
    await db.prisma.product.delete({ where: { slug } });

    const first = await reset(admin).expect(200);
    expect(first.body).toMatchObject({ productsRestored: 1, ordersDeleted: 0 });
    await expect(db.prisma.product.count()).resolves.toBe(DEMO_PRODUCTS.length);
    await expect(db.prisma.order.count()).resolves.toBe(DEMO_ORDERS.length);

    scheduled.length = 0;
    // Once a minute per admin.
    await reset(admin).expect(429);
    const second = await reset(await createAdmin(db.prisma)).expect(200);
    expect(second.body).toEqual({
      productsRestored: 0,
      ordersDeleted: 0,
      sampleOrdersSeeded: DEMO_ORDERS.length,
    });
    expect(scheduled).toEqual([]);
  });
});
