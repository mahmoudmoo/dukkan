import { type Prisma, type PrismaClient, type User } from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

/** Not a real argon2 hash: tests that need login hash a password themselves. */
export const FAKE_PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$not-a-real-hash';

/** A customer by default. */
export function buildUser(
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Prisma.UserUncheckedCreateInput {
  const n = nextSequence();
  return {
    email: `user-${n}@test.example`,
    name: `Test User ${n}`,
    passwordHash: FAKE_PASSWORD_HASH,
    role: 'CUSTOMER',
    ...overrides,
  };
}

export function createUser(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Promise<User> {
  return prisma.user.create({ data: buildUser(overrides) });
}

export function createAdmin(
  prisma: PrismaClient,
  overrides: Partial<Prisma.UserUncheckedCreateInput> = {},
): Promise<User> {
  return createUser(prisma, { role: 'ADMIN', ...overrides });
}
