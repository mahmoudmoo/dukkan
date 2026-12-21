import { BadRequestException } from '@nestjs/common';

import { DisabledMailer, type Mailer, MemoryMailer } from '../mail/mailer';
import {
  hashResetToken,
  newResetToken,
  PasswordResetService,
  resetEmail,
} from './password-reset.service';

import type { AppConfigService } from '../config/app-config.service';
import type { UsersRepository } from '../users/users.repository';
import type { PasswordHasher } from './password-hasher';
import type { PasswordResetRepository } from './password-reset.repository';
import type { RefreshTokenRepository } from './refresh-token.repository';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const USER = { id: 'user-1', email: 'mona@dukkan.test', name: 'Mona', role: 'CUSTOMER' };

interface SetupOptions {
  user?: typeof USER | null;
  mailer?: Mailer;
  consumed?: string | null;
}

function setup(options: SetupOptions = {}) {
  const user = options.user === undefined ? USER : options.user;
  const mailer = options.mailer ?? new MemoryMailer();
  const consumed = options.consumed === undefined ? 'user-1' : options.consumed;
  const users = {
    findByEmail: jest.fn().mockResolvedValue(user),
    setPasswordHash: jest.fn().mockResolvedValue(undefined),
  };
  const tokens = {
    replace: jest.fn().mockResolvedValue(undefined),
    consume: jest.fn().mockResolvedValue(consumed),
  };
  const refreshTokens = { revokeAllForUser: jest.fn().mockResolvedValue(2) };
  const passwords = { hash: jest.fn().mockResolvedValue('argon2-hash') };
  const config = { get: jest.fn().mockReturnValue('https://shop.example') };
  const service = new PasswordResetService(
    users as unknown as UsersRepository,
    tokens as unknown as PasswordResetRepository,
    refreshTokens as unknown as RefreshTokenRepository,
    passwords as unknown as PasswordHasher,
    mailer,
    config as unknown as AppConfigService,
  );
  return { service, users, tokens, refreshTokens, passwords, mailer };
}

/** What the in-memory mailer kept; fails loudly if a test swapped in another mailer. */
function sentBy(mailer: Mailer) {
  if (!(mailer instanceof MemoryMailer)) throw new Error('expected the memory mailer');
  return mailer.sent;
}

describe('reset tokens', () => {
  it('are 43 base64url characters, never the same twice, stored as SHA-256 hex', () => {
    const a = newResetToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(newResetToken()).not.toBe(a);
    expect(hashResetToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashResetToken(a)).not.toContain(a);
  });
});

describe('PasswordResetService.request', () => {
  it('stores only the hash, valid 30 minutes, and emails the link in the chosen language', async () => {
    const { service, tokens, mailer } = setup();

    await service.request({ email: USER.email, locale: 'ar' }, NOW);

    const [userId, hash, expiresAt] = tokens.replace.mock.calls[0] as [string, string, Date];
    expect(userId).toBe('user-1');
    expect(expiresAt).toEqual(new Date('2026-12-21T12:30:00.000Z'));
    const sent = sentBy(mailer);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(USER.email);
    expect(sent[0]?.subject).toContain('دكّان');
    const token = /token=([\w-]+)/.exec(sent[0]?.text ?? '')?.[1] ?? '';
    expect(sent[0]?.text).toContain(`https://shop.example/ar/reset-password?token=${token}`);
    expect(hashResetToken(token)).toBe(hash);
  });

  it('does nothing visible for an unknown email', async () => {
    const { service, tokens, mailer } = setup({ user: null });

    await expect(service.request({ email: 'nobody@dukkan.test', locale: 'en' }, NOW)).resolves.toBe(
      undefined,
    );
    expect(tokens.replace).not.toHaveBeenCalled();
    expect(sentBy(mailer)).toHaveLength(0);
  });

  it('stores no token when no mailer is configured', async () => {
    const { service, tokens } = setup({ mailer: new DisabledMailer() });

    await service.request({ email: USER.email, locale: 'en' }, NOW);

    expect(tokens.replace).not.toHaveBeenCalled();
  });

  it('answers the same when the mail server fails', async () => {
    const mailer = new MemoryMailer();
    jest.spyOn(mailer, 'send').mockRejectedValue(new Error('535 bad credentials'));
    const { service } = setup({ mailer });

    await expect(service.request({ email: USER.email, locale: 'en' }, NOW)).resolves.toBe(
      undefined,
    );
  });
});

describe('PasswordResetService.confirm', () => {
  it('uses up the link, stores the new hash and signs every device out', async () => {
    const { service, tokens, users, passwords, refreshTokens } = setup();
    const token = 'a'.repeat(43);

    await service.confirm({ token, password: 'brand-new-password' }, NOW);

    expect(tokens.consume).toHaveBeenCalledWith(hashResetToken(token), NOW);
    expect(passwords.hash).toHaveBeenCalledWith('brand-new-password');
    expect(users.setPasswordHash).toHaveBeenCalledWith('user-1', 'argon2-hash');
    expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith('user-1');
  });

  it('refuses an unknown, used or expired link without touching the account', async () => {
    const { service, users, refreshTokens } = setup({ consumed: null });

    const attempt = service.confirm({ token: 'a'.repeat(43), password: 'brand-new-password' }, NOW);

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await expect(attempt).rejects.toMatchObject({
      response: { code: 'RESET_TOKEN_INVALID' },
    });
    expect(users.setPasswordHash).not.toHaveBeenCalled();
    expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
  });
});

describe('resetEmail', () => {
  it('writes English with the link and the 30-minute limit', () => {
    const mail = resetEmail('a@b.co', 'https://x/en/reset-password?token=t', 'en');
    expect(mail.subject).toBe('Dukkan: reset your password');
    expect(mail.text).toContain('https://x/en/reset-password?token=t');
    expect(mail.text).toContain('30 minutes');
  });
});
