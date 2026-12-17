// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ErrorCode } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { Clock } from '../../src/common/time/clock';
import { daysBefore } from '../../src/ops/retention';
import { useTestDatabase } from '../db';
import { createCart, createCategory, createProduct, createUser } from '../factories';

import type { App } from 'supertest/types';

/** 03:00 UTC, when Vercel runs the cron. */
const NOW = new Date('2026-12-17T03:00:00Z');
const PATH = '/internal/cron/daily';
const BEARER = `Bearer ${process.env.CRON_SECRET ?? ''}`;

describe('GET /internal/cron/daily (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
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

  it.each([
    ['no token', undefined],
    ['a wrong token', 'Bearer not-the-cron-secret-not-the-cron-secret'],
  ])('answers 401 with %s and changes nothing', async (_label, authorization) => {
    await db.prisma.searchLog.create({
      data: { queryHash: 'h', resultCount: 1, createdAt: daysBefore(NOW, 120) },
    });
    const call = request(server()).get(PATH);
    const res = await (authorization === undefined
      ? call
      : call.set('Authorization', authorization));

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: ErrorCode.UNAUTHORIZED } });
    await expect(db.prisma.searchLog.count()).resolves.toBe(1);
  });

  it('cleans what is past each limit, keeps the rest, and reports the counts', async () => {
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);
    const shopper = await createUser(db.prisma);

    // Guest carts: 31 days idle goes, 29 stays; an account's cart stays however old.
    const oldGuest = await createCart(db.prisma, { updatedAt: daysBefore(NOW, 31) });
    const recentGuest = await createCart(db.prisma, { updatedAt: daysBefore(NOW, 29) });
    const oldAccount = await createCart(db.prisma, {
      userId: shopper.id,
      updatedAt: daysBefore(NOW, 120),
    });

    // Conversations: same 30-day line.
    const oldChat = await db.prisma.assistantConversation.create({
      data: { updatedAt: daysBefore(NOW, 31) },
    });
    const recentChat = await db.prisma.assistantConversation.create({
      data: { updatedAt: daysBefore(NOW, 29) },
    });

    // Assistant proposals: one ran out, one still valid, one already confirmed.
    const action = (expiresAt: Date, status: 'PENDING' | 'CONFIRMED' = 'PENDING') =>
      db.prisma.pendingAssistantAction.create({
        data: {
          cartId: recentGuest.id,
          type: 'ADD_TO_CART',
          productId: product.id,
          quantity: 1,
          status,
          expiresAt,
          resolvedAt: status === 'PENDING' ? null : expiresAt,
        },
      });
    const ranOut = await action(new Date(NOW.getTime() - 60_000));
    const valid = await action(new Date(NOW.getTime() + 60_000));
    await action(new Date(NOW.getTime() - 60_000), 'CONFIRMED');

    // Search log: 91 days goes, 89 stays.
    const log = (days: number) =>
      db.prisma.searchLog.create({
        data: { queryHash: `h${days}`, resultCount: 1, createdAt: daysBefore(NOW, days) },
      });
    await log(91);
    const keptLog = await log(89);

    const res = await request(server()).get(PATH).set('Authorization', BEARER).expect(200);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      expiredActions: 1,
      deletedGuestCarts: 1,
      deletedConversations: 1,
      // The product above starts PENDING and the fake provider embeds it.
      embeddingsRetried: 1,
      embeddingsIndexed: 1,
      embeddingsFailed: 0,
      deletedSearchLogs: 1,
      failedSteps: [],
    });

    const carts = await db.prisma.cart.findMany({ select: { id: true } });
    expect(carts.map((c) => c.id).sort()).toEqual([recentGuest.id, oldAccount.id].sort());
    expect(carts.map((c) => c.id)).not.toContain(oldGuest.id);
    const chats = await db.prisma.assistantConversation.findMany({ select: { id: true } });
    expect(chats.map((c) => c.id)).toEqual([recentChat.id]);
    expect(chats.map((c) => c.id)).not.toContain(oldChat.id);
    await expect(
      db.prisma.pendingAssistantAction.findUniqueOrThrow({ where: { id: ranOut.id } }),
    ).resolves.toMatchObject({ status: 'EXPIRED', resolvedAt: NOW });
    await expect(
      db.prisma.pendingAssistantAction.findUniqueOrThrow({ where: { id: valid.id } }),
    ).resolves.toMatchObject({ status: 'PENDING', resolvedAt: null });
    const logs = await db.prisma.searchLog.findMany({ select: { id: true } });
    expect(logs).toEqual([{ id: keptLog.id }]);
    await expect(
      db.prisma.product.findUniqueOrThrow({ where: { id: product.id } }),
    ).resolves.toMatchObject({ embeddingStatus: 'INDEXED' });

    // Idempotent: a second run finds nothing left to do.
    const again = await request(server()).get(PATH).set('Authorization', BEARER).expect(200);
    expect(again.body).toEqual({
      expiredActions: 0,
      deletedGuestCarts: 0,
      deletedConversations: 0,
      embeddingsRetried: 0,
      embeddingsIndexed: 0,
      embeddingsFailed: 0,
      deletedSearchLogs: 0,
      failedSteps: [],
    });
  });

  it('is hidden from the public API docs', async () => {
    const res = await request(server()).get('/docs-json').expect(200);
    expect(Object.keys((res.body as { paths: object }).paths)).not.toContain(PATH);
  });
});
