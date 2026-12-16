// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { createHash } from 'node:crypto';

import { Controller, Get, type INestApplication, Logger, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema, MeSchema, SessionSchema } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { CurrentUser } from '../../src/auth/decorators/current-user.decorator';
import { Roles } from '../../src/auth/decorators/roles.decorator';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import { createAdmin, createUser } from '../factories';
import { CookieJar, setCookies } from './cookies';

import type { AuthPrincipal } from '../../src/auth/principal';
import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct horse battery';
/** Listed in ADMIN_EMAILS by test/app-env.ts. */
const ADMIN_EMAIL = 'owner@dukkan.test';

/** Test-only route proving `RolesGuard` is wired globally. */
@Controller('__test/admin')
class AdminProbeController {
  @Get()
  @Roles('ADMIN')
  probe(@CurrentUser() principal: AuthPrincipal): AuthPrincipal {
    return principal;
  }
}

@Module({ controllers: [AdminProbeController] })
class AdminProbeModule {}

describe('Auth (integration)', () => {
  const db = useTestDatabase();
  const hasher = new PasswordHasher();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  /** A browser on the storefront origin. */
  const web = {
    post: (path: string) => request(server()).post(path).set('Origin', ORIGIN),
    get: (path: string) => request(server()).get(path),
  };

  const signupBody = (email = 'youssef.ali@dukkan.test') => ({
    name: 'Youssef Ali',
    email,
    password: PASSWORD,
  });

  /** Signs in by password and returns the browser's cookie jar. */
  async function login(email: string): Promise<CookieJar> {
    const res = await web.post('/auth/login').send({ email, password: PASSWORD }).expect(200);
    return new CookieJar().store(res);
  }

  beforeAll(async () => {
    passwordHash = await hasher.hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, AdminProbeModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /auth/signup', () => {
    it('creates a CUSTOMER with an argon2id hash and starts a cookie session', async () => {
      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody(), email: ' Youssef.Ali@Dukkan.Test ' })
        .expect(201);

      expect(SessionSchema.parse(res.body).user).toMatchObject({
        name: 'Youssef Ali',
        email: 'youssef.ali@dukkan.test',
        role: 'CUSTOMER',
      });
      expect(Object.keys(res.body as object)).toEqual(['user']);
      expect(setCookies(res).has('access_token')).toBe(true);
      const row = await db.prisma.user.findUniqueOrThrow({
        where: { email: 'youssef.ali@dukkan.test' },
      });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('ignores a role sent by the client', async () => {
      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody(), role: 'ADMIN' })
        .expect(201);

      expect(res.body).toMatchObject({ user: { role: 'CUSTOMER' } });
      const row = await db.prisma.user.findFirstOrThrow();
      expect(row.role).toBe('CUSTOMER');
    });

    it('returns 400 VALIDATION_ERROR for a short password or a bad email', async () => {
      const res = await web
        .post('/auth/signup')
        .send({ ...signupBody('not-an-email'), password: 'short' })
        .expect(400);

      const { error } = ApiErrorSchema.parse(res.body);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details?.map((detail) => detail.path).sort()).toEqual(['email', 'password']);
      expect(await db.prisma.user.count()).toBe(0);
    });

    it('returns 409 EMAIL_TAKEN for an existing email in any case', async () => {
      await createUser(db.prisma, { email: 'taken@dukkan.test' });

      const res = await web.post('/auth/signup').send(signupBody('Taken@Dukkan.Test')).expect(409);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('EMAIL_TAKEN');
    });

    it('refuses an ADMIN_EMAILS address exactly like a taken one and creates nothing', async () => {
      const reserved = await web.post('/auth/signup').send(signupBody('Owner@Dukkan.test'));
      await createUser(db.prisma, { email: 'taken@dukkan.test' });
      const taken = await web.post('/auth/signup').send(signupBody('taken@dukkan.test'));

      const errorOf = (body: unknown) => {
        const { code, message } = ApiErrorSchema.parse(body).error;
        return { code, message };
      };
      expect(reserved.status).toBe(409);
      expect(errorOf(reserved.body)).toEqual(errorOf(taken.body));
      await expect(db.prisma.user.count({ where: { email: ADMIN_EMAIL } })).resolves.toBe(0);
      expect(setCookies(reserved).size).toBe(0);
    });
  });

  describe('session cookies', () => {
    it('are HttpOnly, SameSite, correctly scoped, and not Secure over plain HTTP in tests', async () => {
      const res = await web.post('/auth/signup').send(signupBody()).expect(201);
      const cookies = setCookies(res);

      expect(cookies.get('access_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Lax',
        path: '/',
        'max-age': '900',
      });
      expect(cookies.get('refresh_token')?.attributes).toMatchObject({
        httponly: true,
        samesite: 'Strict',
        path: '/api/auth',
        'max-age': String(30 * 24 * 3600),
      });
      expect(cookies.get('has_session')?.value).toBe('1');
      // `Secure` is set when NODE_ENV=production (unit-tested in auth-cookies.spec.ts).
      expect(cookies.get('access_token')?.attributes.secure).toBeUndefined();
    });

    it('signup → me → refresh (rotation) → logout → refresh fails', async () => {
      const jar = new CookieJar();
      jar.store(await web.post('/auth/signup').send(signupBody()).expect(201));
      const firstRefresh = jar.get('refresh_token');

      const me = await web.get('/me').set('Cookie', jar.header()).expect(200);
      expect(MeSchema.parse(me.body).email).toBe('youssef.ali@dukkan.test');

      const refreshed = await web.post('/auth/refresh').set('Cookie', jar.header()).expect(200);
      expect(SessionSchema.parse(refreshed.body).user.name).toBe('Youssef Ali');
      jar.store(refreshed);
      expect(jar.get('refresh_token')).not.toBe(firstRefresh);

      const out = await web.post('/auth/logout').set('Cookie', jar.header()).expect(204);
      const cleared = setCookies(out);
      expect(cleared.get('access_token')?.value).toBe('');
      expect(cleared.get('refresh_token')?.attributes.path).toBe('/api/auth');

      const after = await web
        .post('/auth/refresh')
        .set('Cookie', `refresh_token=${jar.get('refresh_token') ?? ''}`)
        .expect(401);
      expect(ApiErrorSchema.parse(after.body).error.code).toBe('SESSION_EXPIRED');
    });

    it('stores only the SHA-256 of refresh tokens', async () => {
      const jar = new CookieJar().store(
        await web.post('/auth/signup').send(signupBody()).expect(201),
      );
      const raw = jar.get('refresh_token') ?? '';

      const rows = await db.prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
      expect(JSON.stringify(rows)).not.toContain(raw);
    });

    it('refresh without a cookie or with garbage answers 401 and clears the cookies', async () => {
      const none = await web.post('/auth/refresh').expect(401);
      expect(ApiErrorSchema.parse(none.body).error.code).toBe('SESSION_EXPIRED');
      expect(setCookies(none).get('access_token')?.value).toBe('');

      await web.post('/auth/refresh').set('Cookie', 'refresh_token=garbage').expect(401);
    });

    it('refresh ignores a token sent in the body', async () => {
      const jar = new CookieJar().store(
        await web.post('/auth/signup').send(signupBody()).expect(201),
      );

      await web
        .post('/auth/refresh')
        .send({ refreshToken: jar.get('refresh_token') })
        .expect(401);
    });

    it('logout without a session still answers 204', async () => {
      await web.post('/auth/logout').expect(204);
    });
  });

  describe('refresh rotation and family revocation', () => {
    it('rotates within one family and links the old token to its successor', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const jar = await login('p@dukkan.test');

      jar.store(await web.post('/auth/refresh').set('Cookie', jar.header()).expect(200));

      const rows = await db.prisma.refreshToken.findMany({ orderBy: { createdAt: 'asc' } });
      expect(rows).toHaveLength(2);
      expect(new Set(rows.map((row) => row.familyId)).size).toBe(1);
      expect(rows[0]?.replacedById).toBe(rows[1]?.id);
      expect(rows[0]?.revokedAt).not.toBeNull();
    });

    it('a reused token gets 401 and revokes its whole family, but not other sessions', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const laptop = await login('p@dukkan.test');
      const phone = await login('p@dukkan.test');
      const stolen = laptop.get('refresh_token') ?? '';
      laptop.store(await web.post('/auth/refresh').set('Cookie', laptop.header()).expect(200));

      // Someone replays the laptop's first (already rotated) token.
      const reuse = await web
        .post('/auth/refresh')
        .set('Cookie', `refresh_token=${stolen}`)
        .expect(401);
      expect(ApiErrorSchema.parse(reuse.body).error.code).toBe('SESSION_EXPIRED');

      // The legitimate successor is dead too: the family is revoked.
      await web.post('/auth/refresh').set('Cookie', laptop.header()).expect(401);
      // The phone signed in separately (its own family) and keeps working.
      await web.post('/auth/refresh').set('Cookie', phone.header()).expect(200);
    });

    it('logout revokes the presented token only', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const laptop = await login('p@dukkan.test');
      const phone = await login('p@dukkan.test');

      await web.post('/auth/logout').set('Cookie', laptop.header()).expect(204);

      await web.post('/auth/refresh').set('Cookie', laptop.header()).expect(401);
      await web.post('/auth/refresh').set('Cookie', phone.header()).expect(200);
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
    });

    it('signs in with any-case email', async () => {
      const res = await web
        .post('/auth/login')
        .send({ email: 'P@Dukkan.Test', password: PASSWORD })
        .expect(200);

      expect(SessionSchema.parse(res.body).user).toMatchObject({
        email: 'p@dukkan.test',
        role: 'CUSTOMER',
      });
      expect(setCookies(res).has('access_token')).toBe(true);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const wrong = await web
        .post('/auth/login')
        .send({ email: 'p@dukkan.test', password: 'wrong password' })
        .expect(401);
      const unknown = await web
        .post('/auth/login')
        .send({ email: 'nobody@dukkan.test', password: PASSWORD })
        .expect(401);

      const a = ApiErrorSchema.parse(wrong.body).error;
      const b = ApiErrorSchema.parse(unknown.body).error;
      expect(a.code).toBe('INVALID_CREDENTIALS');
      expect({ code: b.code, message: b.message }).toEqual({ code: a.code, message: a.message });
    });

    it('returns 400 for a missing password', async () => {
      const res = await web.post('/auth/login').send({ email: 'p@dukkan.test' }).expect(400);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('rate limits to 5 attempts per minute per IP with 429 and Retry-After', async () => {
      const attempt = () =>
        web.post('/auth/login').send({ email: 'p@dukkan.test', password: 'nope-nope' });
      for (let i = 0; i < 5; i += 1) {
        await attempt().expect(401);
      }

      const blocked = await attempt().expect(429);

      expect(ApiErrorSchema.parse(blocked.body).error.code).toBe('RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      // Even the right password is refused until the window ends.
      await web
        .post('/auth/login')
        .send({ email: 'p@dukkan.test', password: PASSWORD })
        .expect(429);
      // The bucket key is a hash, never the raw client IP.
      const buckets = await db.prisma.rateLimitBucket.findMany();
      expect(buckets.length).toBeGreaterThan(0);
      expect(JSON.stringify(buckets)).not.toContain('127.0.0.1');
    });

    it('rate limits signup the same way', async () => {
      for (let i = 0; i < 5; i += 1) {
        await web
          .post('/auth/signup')
          .send(signupBody(`s${String(i)}@dukkan.test`))
          .expect(201);
      }

      await web.post('/auth/signup').send(signupBody('s5@dukkan.test')).expect(429);
      await expect(db.prisma.user.count({ where: { email: 's5@dukkan.test' } })).resolves.toBe(0);
    });

    it('logs failed attempts with a masked email, never the address itself', async () => {
      const calls: unknown[] = [];
      const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
        jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
          calls.push(args);
        }),
      );
      try {
        await web
          .post('/auth/login')
          .send({ email: 'p@dukkan.test', password: 'wrong password' })
          .expect(401);
        await web.post('/auth/signup').send(signupBody('new@dukkan.test')).expect(201);
      } finally {
        spies.forEach((spy) => {
          spy.mockRestore();
        });
      }

      const logged = JSON.stringify(calls);
      expect(logged).toContain('p***@dukkan.test');
      expect(logged).not.toContain('p@dukkan.test');
      expect(logged).not.toContain('new@dukkan.test');
    });
  });

  describe('ADMIN_EMAILS', () => {
    it('promotes a listed customer at sign-in, in the response, the database and /me', async () => {
      const row = await createUser(db.prisma, { email: ADMIN_EMAIL, passwordHash });
      expect(row.role).toBe('CUSTOMER');

      const res = await web
        .post('/auth/login')
        .send({ email: 'OWNER@dukkan.test', password: PASSWORD })
        .expect(200);
      const jar = new CookieJar().store(res);

      expect(SessionSchema.parse(res.body).user.role).toBe('ADMIN');
      const updated = await db.prisma.user.findUniqueOrThrow({ where: { id: row.id } });
      expect(updated.role).toBe('ADMIN');
      const me = await web.get('/me').set('Cookie', jar.header()).expect(200);
      expect(MeSchema.parse(me.body).role).toBe('ADMIN');
      await web.get('/__test/admin').set('Cookie', jar.header()).expect(200);
    });

    it('never promotes anyone else', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });

      const jar = await login('p@dukkan.test');

      const me = await web.get('/me').set('Cookie', jar.header()).expect(200);
      expect(MeSchema.parse(me.body).role).toBe('CUSTOMER');
    });
  });

  describe('GET /me', () => {
    it('returns id, name, email and role, and nothing secret', async () => {
      const user = await createUser(db.prisma, {
        email: 'p@dukkan.test',
        name: 'Nour Hassan',
        passwordHash,
      });
      const jar = await login('p@dukkan.test');

      const res = await web.get('/me').set('Cookie', jar.header()).expect(200);

      expect(res.body).toEqual({
        id: user.id,
        name: 'Nour Hassan',
        email: 'p@dukkan.test',
        role: 'CUSTOMER',
      });
      expect(JSON.stringify(res.body)).not.toContain('argon2');
    });

    it.each([
      ['no token', {}],
      ['a forged cookie', { Cookie: 'access_token=forged.token.value' }],
    ])('returns 401 UNAUTHORIZED with %s', async (_label, headers) => {
      const res = await web.get('/me').set(headers).expect(401);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    });

    it('ignores a valid access token sent as a Bearer header (cookies only)', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const jar = await login('p@dukkan.test');

      await web
        .get('/me')
        .set('Authorization', `Bearer ${jar.get('access_token') ?? ''}`)
        .expect(401);
    });
  });

  describe('CSRF (Origin check)', () => {
    it('rejects state-changing calls from a foreign or missing origin with 403', async () => {
      const foreign = await request(server())
        .post('/auth/signup')
        .set('Origin', 'https://evil.example')
        .send(signupBody())
        .expect(403);
      expect(ApiErrorSchema.parse(foreign.body).error.code).toBe('FORBIDDEN');

      await request(server())
        .post('/auth/login')
        .send({ email: 'a@b.eg', password: 'x' })
        .expect(403);
      expect(await db.prisma.user.count()).toBe(0);
    });

    it('rejects a cross-site logout or refresh carrying the session cookies', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const jar = await login('p@dukkan.test');

      for (const path of ['/auth/logout', '/auth/refresh']) {
        await request(server())
          .post(path)
          .set('Origin', 'https://evil.example')
          .set('Cookie', jar.header())
          .expect(403);
      }
      // The session survived both attempts.
      await web.post('/auth/refresh').set('Cookie', jar.header()).expect(200);
    });

    it('accepts a Vercel preview origin listed with a wildcard', async () => {
      await request(server())
        .post('/auth/signup')
        .set('Origin', 'https://dukkan-web-abc123-mahmoud-ashraf2.vercel.app')
        .send(signupBody())
        .expect(201);
    });
  });

  describe('roles', () => {
    it('lets an admin through to an @Roles("ADMIN") route with the role from the token', async () => {
      const admin = await createAdmin(db.prisma, { email: 'staff@dukkan.test', passwordHash });
      const jar = await login('staff@dukkan.test');

      const res = await web.get('/__test/admin').set('Cookie', jar.header()).expect(200);

      expect(res.body).toEqual({ userId: admin.id, role: 'ADMIN' });
    });

    it('returns 403 FORBIDDEN to a customer', async () => {
      await createUser(db.prisma, { email: 'p@dukkan.test', passwordHash });
      const jar = await login('p@dukkan.test');

      const res = await web.get('/__test/admin').set('Cookie', jar.header()).expect(403);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
    });

    it('returns 401 before any role check without a session', async () => {
      await web.get('/__test/admin').expect(401);
    });
  });
});
