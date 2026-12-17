// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ACCESS_TOKEN_COOKIE } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { useTestDatabase } from '../db';
import { createUser } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';

interface RouteLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** The Express app's router: `router` in Express 5, `_router` before it. */
interface ExpressRouterHost {
  router?: { stack: RouteLayer[] };
  _router?: { stack: RouteLayer[] };
}

/** Every route Express knows, as `METHOD /path`, read from the router after Nest mounted it. */
function listRoutes(app: INestApplication): { method: string; path: string }[] {
  const express = app.getHttpAdapter().getInstance() as ExpressRouterHost;
  const stack: RouteLayer[] = (express.router ?? express._router)?.stack ?? [];
  return stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods).map((method) => ({
          method: method.toUpperCase(),
          path: layer.route?.path ?? '',
        }))
      : [],
  );
}

/**
 * Route walker: no /admin route can be added without the ADMIN check. A visitor gets 401 and a
 * signed-in customer 403 on every one of them, before any validation or database work.
 */
describe('every /admin route is ADMIN only (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds the admin routes (so the walk below is not empty)', () => {
    const admin = listRoutes(app).filter((r) => r.path.startsWith('/admin'));
    expect(admin.length).toBeGreaterThanOrEqual(10);
    expect(admin).toEqual(
      expect.arrayContaining([
        { method: 'GET', path: '/admin/overview' },
        { method: 'POST', path: '/admin/reset-demo' },
      ]),
    );
  });

  it('answers 401 to a visitor and 403 to a customer on every /admin route', async () => {
    const customer = await createUser(db.prisma);
    const token = app.get(TokenService).signAccessToken({ userId: customer.id, role: 'CUSTOMER' });
    const cookie = `${ACCESS_TOKEN_COOKIE}=${token}`;
    const admin = listRoutes(app).filter((r) => r.path.startsWith('/admin'));

    const results: string[] = [];
    for (const { method, path } of admin) {
      const url = path.replace(/:[A-Za-z]+/g, 'not-a-real-id');
      const call = (withCookie: boolean) => {
        const req = request(server())
          [method.toLowerCase() as 'get' | 'post' | 'patch' | 'put' | 'delete'](url)
          .set('Origin', ORIGIN);
        return withCookie ? req.set('Cookie', cookie) : req;
      };
      const visitor = await call(false);
      const signedIn = await call(true);
      results.push(`${method} ${path} → ${visitor.status} / ${signedIn.status}`);
    }

    expect(results).toEqual(admin.map(({ method, path }) => `${method} ${path} → 401 / 403`));
  });
});
