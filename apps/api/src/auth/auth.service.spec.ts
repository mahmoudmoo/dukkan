import { ConflictException, Logger, UnauthorizedException } from '@nestjs/common';

import { EmailTakenError, type UserRecord, type UsersRepository } from '../users/users.repository';
import { AuthService } from './auth.service';

import type { AppConfigService } from '../config/app-config.service';
import type { PasswordHasher } from './password-hasher';
import type { RefreshTokenRepository, StoredRefreshToken } from './refresh-token.repository';
import type { TokenService } from './token.service';

const NOW = new Date('2026-12-10T10:00:00Z');
const DAY_MS = 86_400_000;

const ADMIN_EMAIL = 'owner@dukkan.test';

const customer: UserRecord = {
  id: 'u1',
  email: 'youssef.ali@dukkan.test',
  name: 'Youssef Ali',
  passwordHash: '$argon2id$stored',
  role: 'CUSTOMER',
};

const storedToken: StoredRefreshToken = {
  id: 'rt1',
  userId: 'u1',
  familyId: 'fam1',
  tokenHash: 'aa',
  expiresAt: new Date(NOW.getTime() + DAY_MS),
  revokedAt: null,
};

function setup(adminEmails: string[] = [ADMIN_EMAIL]) {
  const users = {
    findByEmail: jest.fn().mockResolvedValue(customer),
    findById: jest.fn().mockResolvedValue(customer),
    createCustomer: jest.fn().mockResolvedValue(customer),
    promoteToAdmin: jest.fn((id: string) =>
      Promise.resolve({ ...customer, id, email: ADMIN_EMAIL, role: 'ADMIN' }),
    ),
  };
  const config = { get: jest.fn().mockReturnValue(adminEmails) };
  const refreshTokens = {
    create: jest.fn().mockResolvedValue(storedToken),
    findByHash: jest.fn().mockResolvedValue(storedToken),
    rotate: jest.fn().mockResolvedValue({ ...storedToken, id: 'rt2' }),
    revoke: jest.fn().mockResolvedValue(undefined),
    revokeFamily: jest.fn().mockResolvedValue(3),
  };
  const passwords = {
    hash: jest.fn().mockResolvedValue('$argon2id$new'),
    verify: jest.fn().mockResolvedValue(true),
    verifyDummy: jest.fn().mockResolvedValue(false),
  };
  const tokens = {
    signAccessToken: jest.fn().mockReturnValue('access.jwt'),
    generateRefreshToken: jest.fn().mockReturnValue({ token: 'raw-refresh', hash: 'bb' }),
    newFamilyId: jest.fn().mockReturnValue('fam-new'),
    hashRefreshToken: jest.fn().mockReturnValue('aa'),
    hashesEqual: jest.fn((a: string, b: string) => a === b),
  };
  const service = new AuthService(
    users as unknown as UsersRepository,
    refreshTokens as unknown as RefreshTokenRepository,
    passwords as unknown as PasswordHasher,
    tokens as unknown as TokenService,
    config as unknown as AppConfigService,
  );
  return { service, users, refreshTokens, passwords, tokens, config };
}

async function codeOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { getResponse: () => { code?: string } }).getResponse().code;
  }
  throw new Error('expected a rejection');
}

describe('AuthService', () => {
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    warn.mockRestore();
    log.mockRestore();
  });

  describe('signup', () => {
    const input = {
      name: 'Youssef Ali',
      email: 'youssef.ali@dukkan.test',
      password: 'correct horse',
    };

    it('hashes the password, creates a customer and starts a new token family', async () => {
      const { service, users, refreshTokens, tokens } = setup();

      const result = await service.signup(input);

      expect(users.createCustomer).toHaveBeenCalledWith({
        name: 'Youssef Ali',
        email: 'youssef.ali@dukkan.test',
        passwordHash: '$argon2id$new',
      });
      expect(refreshTokens.create).toHaveBeenCalledWith({
        userId: 'u1',
        familyId: 'fam-new',
        tokenHash: 'bb',
        expiresAt: new Date(NOW.getTime() + 30 * DAY_MS),
      });
      expect(tokens.signAccessToken).toHaveBeenCalledWith({
        userId: 'u1',
        role: 'CUSTOMER',
      });
      expect(result).toEqual({
        user: expect.objectContaining({ id: 'u1', role: 'CUSTOMER' }) as unknown,
        tokens: { accessToken: 'access.jwt', refreshToken: 'raw-refresh', expiresIn: 900 },
      });
      expect(JSON.stringify(result.user)).not.toContain('argon2');
    });

    it('ignores any role smuggled into the input', async () => {
      const { service, users } = setup();

      await service.signup({ ...input, role: 'ADMIN' } as typeof input);

      expect(users.createCustomer).toHaveBeenCalledWith(
        expect.not.objectContaining({ role: expect.anything() as unknown }),
      );
    });

    it('maps a taken email to 409 EMAIL_TAKEN', async () => {
      const { service, users } = setup();
      users.createCustomer.mockRejectedValue(new EmailTakenError());

      const promise = service.signup(input);
      await expect(promise).rejects.toBeInstanceOf(ConflictException);
      expect(await codeOf(service.signup(input))).toBe('EMAIL_TAKEN');
    });

    it('rethrows unexpected errors', async () => {
      const { service, users } = setup();
      users.createCustomer.mockRejectedValue(new Error('db down'));

      await expect(service.signup(input)).rejects.toThrow('db down');
    });

    it.each([ADMIN_EMAIL, 'Owner@Dukkan.test'])(
      'refuses an ADMIN_EMAILS address (%s) exactly like a taken email',
      async (email) => {
        const { service, users, passwords } = setup();

        expect(await codeOf(service.signup({ ...input, email }))).toBe('EMAIL_TAKEN');
        // The password is still hashed so timing does not reveal the list.
        expect(passwords.hash).toHaveBeenCalled();
        expect(users.createCustomer).not.toHaveBeenCalled();
      },
    );
  });

  describe('login', () => {
    const input = { email: 'youssef.ali@dukkan.test', password: 'correct horse' };

    it('starts a session with the stored role', async () => {
      const { service, passwords, tokens, users } = setup();
      users.findByEmail.mockResolvedValue({ ...customer, id: 'u9', role: 'ADMIN' });

      const result = await service.login(input);

      expect(passwords.verify).toHaveBeenCalledWith('$argon2id$stored', 'correct horse');
      expect(tokens.signAccessToken).toHaveBeenCalledWith({ userId: 'u9', role: 'ADMIN' });
      expect(users.promoteToAdmin).not.toHaveBeenCalled();
      expect(result.tokens.refreshToken).toBe('raw-refresh');
    });

    it('promotes an ADMIN_EMAILS account before signing the access token', async () => {
      const { service, tokens, users } = setup();
      users.findByEmail.mockResolvedValue({ ...customer, email: 'OWNER@dukkan.test' });

      const result = await service.login({ ...input, email: 'OWNER@dukkan.test' });

      expect(users.promoteToAdmin).toHaveBeenCalledWith('u1');
      expect(tokens.signAccessToken).toHaveBeenCalledWith({ userId: 'u1', role: 'ADMIN' });
      expect(result.user.role).toBe('ADMIN');
      expect(log).toHaveBeenCalledWith(
        { userId: 'u1' },
        'Account promoted to ADMIN from ADMIN_EMAILS',
      );
    });

    it('leaves roles alone when ADMIN_EMAILS is empty', async () => {
      const { service, tokens, users } = setup([]);
      users.findByEmail.mockResolvedValue({ ...customer, email: ADMIN_EMAIL });

      await service.login({ ...input, email: ADMIN_EMAIL });

      expect(users.promoteToAdmin).not.toHaveBeenCalled();
      expect(tokens.signAccessToken).toHaveBeenCalledWith({ userId: 'u1', role: 'CUSTOMER' });
    });

    it('rejects a wrong password with INVALID_CREDENTIALS', async () => {
      const { service, passwords } = setup();
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(input)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(await codeOf(service.login(input))).toBe('INVALID_CREDENTIALS');
    });

    it.each([
      ['an unknown email', null],
      ['a Google-only account without a password', { ...customer, passwordHash: null }],
    ])('rejects %s identically, after a dummy verification', async (_label, user) => {
      const { service, users, passwords } = setup();
      users.findByEmail.mockResolvedValue(user);

      expect(await codeOf(service.login(input))).toBe('INVALID_CREDENTIALS');
      expect(passwords.verifyDummy).toHaveBeenCalledWith('correct horse');
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('logs failed attempts with a masked email only', async () => {
      const { service, passwords } = setup();
      passwords.verify.mockResolvedValue(false);

      await service.login(input).catch(() => undefined);

      expect(warn).toHaveBeenCalledWith(
        { emailMasked: 'y***@dukkan.test' },
        'Failed login attempt',
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain('youssef.ali');
    });
  });

  describe('refresh', () => {
    it('rotates within the same family and re-reads the user', async () => {
      const { service, refreshTokens, users } = setup();

      const result = await service.refresh('raw-old');

      expect(refreshTokens.findByHash).toHaveBeenCalledWith('aa');
      expect(users.findById).toHaveBeenCalledWith('u1');
      expect(refreshTokens.rotate).toHaveBeenCalledWith('rt1', {
        userId: 'u1',
        familyId: 'fam1',
        tokenHash: 'bb',
        expiresAt: new Date(NOW.getTime() + 30 * DAY_MS),
      });
      expect(result.tokens).toEqual({
        accessToken: 'access.jwt',
        refreshToken: 'raw-refresh',
        expiresIn: 900,
      });
    });

    it('rejects a missing token', async () => {
      const { service, refreshTokens } = setup();

      expect(await codeOf(service.refresh(undefined))).toBe('SESSION_EXPIRED');
      expect(refreshTokens.findByHash).not.toHaveBeenCalled();
    });

    it('rejects an unknown token', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue(null);

      expect(await codeOf(service.refresh('nope'))).toBe('SESSION_EXPIRED');
    });

    it('rejects a lookup whose hash does not match exactly', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue({ ...storedToken, tokenHash: 'cc' });

      expect(await codeOf(service.refresh('raw'))).toBe('SESSION_EXPIRED');
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });

    it('revokes the whole family when a rotated token is reused', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue({ ...storedToken, revokedAt: NOW });

      expect(await codeOf(service.refresh('raw-old'))).toBe('SESSION_EXPIRED');
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam1');
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        { userId: 'u1', revoked: 3 },
        'Refresh token reuse detected; token family revoked',
      );
    });

    it('rejects an expired token without revoking anything', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.findByHash.mockResolvedValue({ ...storedToken, expiresAt: NOW });

      expect(await codeOf(service.refresh('raw'))).toBe('SESSION_EXPIRED');
      expect(refreshTokens.revokeFamily).not.toHaveBeenCalled();
    });

    it('rejects a token whose user was deleted', async () => {
      const { service, users } = setup();
      users.findById.mockResolvedValue(null);

      expect(await codeOf(service.refresh('raw'))).toBe('SESSION_EXPIRED');
    });

    it('treats losing the rotation race as reuse and revokes the family', async () => {
      const { service, refreshTokens } = setup();
      refreshTokens.rotate.mockResolvedValue(null);

      expect(await codeOf(service.refresh('raw'))).toBe('SESSION_EXPIRED');
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith('fam1');
    });
  });

  describe('logout', () => {
    it('revokes the presented token', async () => {
      const { service, refreshTokens } = setup();

      await service.logout('raw');

      expect(refreshTokens.revoke).toHaveBeenCalledWith('rt1');
    });

    it('does nothing without a token, for an unknown one or a hash mismatch', async () => {
      const { service, refreshTokens } = setup();

      await service.logout(undefined);
      refreshTokens.findByHash.mockResolvedValueOnce(null);
      await service.logout('unknown');
      refreshTokens.findByHash.mockResolvedValueOnce({ ...storedToken, tokenHash: 'cc' });
      await service.logout('mismatch');

      expect(refreshTokens.revoke).not.toHaveBeenCalled();
    });
  });
});
