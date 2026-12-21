// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { ApiErrorSchema } from '@dukkan/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { hashResetToken } from '../../src/auth/password-reset.service';
import { Mailer, type MemoryMailer } from '../../src/mail/mailer';
import { useTestDatabase } from '../db';
import { createUser } from '../factories';

import type { App } from 'supertest/types';

const ORIGIN = 'http://localhost:3000';
const OLD_PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a brand new password';
const EMAIL = 'mona.adel@dukkan.test';

describe('Forgot password (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let mailer: MemoryMailer;
  const server = (): App => app.getHttpServer() as App;
  const post = (path: string) => request(server()).post(path).set('Origin', ORIGIN);

  /** The token in the newest email's link. */
  const lastToken = (): string => {
    const text = mailer.sent.at(-1)?.text ?? '';
    return /reset-password\?token=([\w-]+)/.exec(text)?.[1] ?? '';
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    mailer = app.get(Mailer);
  });

  beforeEach(async () => {
    mailer.sent.length = 0;
    await createUser(db.prisma, {
      email: EMAIL,
      passwordHash: await new PasswordHasher().hash(OLD_PASSWORD),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('emails a link, sets the new password with it, and signs every device out', async () => {
    const before = await post('/auth/login').send({ email: EMAIL, password: OLD_PASSWORD });
    expect(before.status).toBe(200);

    await post('/auth/password-reset')
      .send({ email: ' Mona.Adel@Dukkan.test', locale: 'en' })
      .expect(204);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.to).toBe(EMAIL);
    const token = lastToken();
    expect(mailer.sent[0]?.text).toContain(
      `http://localhost:3000/en/reset-password?token=${token}`,
    );
    const stored = await db.prisma.passwordResetToken.findFirstOrThrow();
    expect(stored.tokenHash).toBe(hashResetToken(token));
    expect(stored.tokenHash).not.toContain(token);

    await post('/auth/password-reset/confirm').send({ token, password: NEW_PASSWORD }).expect(204);

    const live = await db.prisma.refreshToken.count({ where: { revokedAt: null } });
    expect(live).toBe(0);
    await post('/auth/login').send({ email: EMAIL, password: NEW_PASSWORD }).expect(200);
  });

  it('answers 204 for an unknown email and sends nothing', async () => {
    await post('/auth/password-reset')
      .send({ email: 'nobody@dukkan.test', locale: 'ar' })
      .expect(204);

    expect(mailer.sent).toHaveLength(0);
    expect(await db.prisma.passwordResetToken.count()).toBe(0);
  });

  it('refuses a link the second time, and an older link once a newer one exists', async () => {
    await post('/auth/password-reset').send({ email: EMAIL, locale: 'ar' }).expect(204);
    const first = lastToken();
    await post('/auth/password-reset').send({ email: EMAIL, locale: 'ar' }).expect(204);
    const second = lastToken();
    expect(second).not.toBe(first);

    const stale = await post('/auth/password-reset/confirm')
      .send({ token: first, password: NEW_PASSWORD })
      .expect(400);
    expect(ApiErrorSchema.parse(stale.body).error.code).toBe('RESET_TOKEN_INVALID');

    await post('/auth/password-reset/confirm')
      .send({ token: second, password: NEW_PASSWORD })
      .expect(204);
    const reused = await post('/auth/password-reset/confirm')
      .send({ token: second, password: 'yet another password' })
      .expect(400);
    expect(ApiErrorSchema.parse(reused.body).error.code).toBe('RESET_TOKEN_INVALID');
  });

  it('refuses an expired link and leaves the password as it was', async () => {
    const user = await db.prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    const token = 'e'.repeat(43);
    await db.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    await post('/auth/password-reset/confirm').send({ token, password: NEW_PASSWORD }).expect(400);
    await post('/auth/login').send({ email: EMAIL, password: OLD_PASSWORD }).expect(200);
  });

  it('holds the new password to the signup policy', async () => {
    const res = await post('/auth/password-reset/confirm')
      .send({ token: 'a'.repeat(43), password: 'short' })
      .expect(400);
    expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });
});
