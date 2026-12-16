import {
  AuthIdentityRepository,
  IdentityConflictError,
} from '../../src/auth/auth-identity.repository';
import { RefreshTokenRepository } from '../../src/auth/refresh-token.repository';
import { RateLimitRepository } from '../../src/common/throttler/rate-limit.repository';
import { EmailTakenError, UsersRepository } from '../../src/users/users.repository';
import { useTestDatabase } from '../db';
import { createRefreshToken, createUser } from '../factories';

import type { PrismaService } from '../../src/database/prisma.service';

const DAY_MS = 86_400_000;

describe('auth repositories (integration)', () => {
  const db = useTestDatabase();
  const prisma = () => db.prisma as unknown as PrismaService;

  describe('UsersRepository', () => {
    const customer = {
      name: 'Youssef Ali',
      email: 'youssef@dukkan.test',
      passwordHash: '$argon2id$x',
    };

    it('creates a customer and maps a duplicate email to EmailTakenError', async () => {
      const users = new UsersRepository(prisma());

      await expect(users.createCustomer(customer)).resolves.toMatchObject({
        ...customer,
        role: 'CUSTOMER',
      });
      await expect(users.createCustomer(customer)).rejects.toBeInstanceOf(EmailTakenError);
    });

    it('finds by email and id, and promotes only the given row', async () => {
      const users = new UsersRepository(prisma());
      const user = await createUser(db.prisma, { email: 'owner@dukkan.test' });
      const other = await createUser(db.prisma);

      await expect(users.findByEmail('owner@dukkan.test')).resolves.toMatchObject({ id: user.id });
      await expect(users.findById('missing')).resolves.toBeNull();
      await expect(users.promoteToAdmin(user.id)).resolves.toMatchObject({
        id: user.id,
        role: 'ADMIN',
      });
      const untouched = await db.prisma.user.findUniqueOrThrow({ where: { id: other.id } });
      expect(untouched.role).toBe('CUSTOMER');
    });
  });

  describe('AuthIdentityRepository', () => {
    const google = { name: 'Nour', email: 'nour@gmail.example' };

    it('creates a password-less customer with its Google identity in one write', async () => {
      const identities = new AuthIdentityRepository(prisma());

      const user = await identities.createGoogleCustomer({ ...google, subject: 'sub-1' });

      expect(user).toMatchObject({ role: 'CUSTOMER', passwordHash: null });
      await expect(identities.findUserByGoogleSubject('sub-1')).resolves.toMatchObject({
        id: user.id,
      });
      await expect(identities.hasGoogleIdentity(user.id)).resolves.toBe(true);
      await expect(identities.findUserByGoogleSubject('unknown')).resolves.toBeNull();
    });

    it('maps a duplicate email or sub to IdentityConflictError and writes nothing', async () => {
      const identities = new AuthIdentityRepository(prisma());
      await identities.createGoogleCustomer({ ...google, subject: 'sub-1' });

      await expect(
        identities.createGoogleCustomer({ ...google, subject: 'sub-2' }),
      ).rejects.toBeInstanceOf(IdentityConflictError);
      await expect(
        identities.createGoogleCustomer({
          ...google,
          email: 'other@gmail.example',
          subject: 'sub-1',
        }),
      ).rejects.toBeInstanceOf(IdentityConflictError);
      expect(await db.prisma.user.count()).toBe(1);
    });

    it('links a Google account to an existing user once', async () => {
      const identities = new AuthIdentityRepository(prisma());
      const user = await createUser(db.prisma);
      const other = await createUser(db.prisma);

      await expect(identities.hasGoogleIdentity(user.id)).resolves.toBe(false);
      await identities.linkGoogle(user.id, 'sub-9');

      await expect(identities.findUserByGoogleSubject('sub-9')).resolves.toMatchObject({
        id: user.id,
      });
      await expect(identities.linkGoogle(other.id, 'sub-9')).rejects.toBeInstanceOf(
        IdentityConflictError,
      );
    });
  });

  describe('RefreshTokenRepository', () => {
    it('lets exactly one of two concurrent rotations win', async () => {
      const tokens = new RefreshTokenRepository(prisma());
      const user = await createUser(db.prisma);
      const old = await createRefreshToken(db.prisma, user.id, { familyId: 'fam' });
      const next = (hash: string) => ({
        userId: user.id,
        familyId: 'fam',
        tokenHash: hash,
        expiresAt: new Date(Date.now() + DAY_MS),
      });

      const results = await Promise.all([
        tokens.rotate(old.id, next('a'.repeat(64))),
        tokens.rotate(old.id, next('b'.repeat(64))),
      ]);

      expect(results.filter((result) => result !== null)).toHaveLength(1);
      // The loser's token was rolled back: only the original and the winner exist.
      expect(await db.prisma.refreshToken.count()).toBe(2);
    });

    it('revokes one family only', async () => {
      const tokens = new RefreshTokenRepository(prisma());
      const user = await createUser(db.prisma);
      await createRefreshToken(db.prisma, user.id, { familyId: 'stolen' });
      await createRefreshToken(db.prisma, user.id, { familyId: 'stolen' });
      const other = await createRefreshToken(db.prisma, user.id, { familyId: 'other-device' });

      await expect(tokens.revokeFamily('stolen')).resolves.toBe(2);

      const otherRow = await db.prisma.refreshToken.findUniqueOrThrow({ where: { id: other.id } });
      expect(otherRow.revokedAt).toBeNull();
    });
  });

  describe('RateLimitRepository', () => {
    it('counts hits in one window and deletes expired windows', async () => {
      const limits = new RateLimitRepository(prisma());

      await limits.hit('k', 60_000);
      const second = await limits.hit('k', 60_000);
      expect(second.hits).toBe(2);

      await expect(limits.deleteExpired(new Date(Date.now() + 120_000))).resolves.toBe(1);
    });
  });
});
