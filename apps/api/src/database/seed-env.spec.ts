import { SeedEnvSchema } from './seed-env';

const URL = 'postgresql://dukkan:dukkan@localhost:5432/dukkan';
const VALID = {
  DATABASE_URL: URL,
  SEED_ADMIN_PASSWORD: 'long-enough-admin',
  SEED_SHOPPER_PASSWORD: 'long-enough-shopper',
};

describe('SeedEnvSchema', () => {
  it('accepts a Postgres URL and long enough demo passwords, dropping other variables', () => {
    expect(SeedEnvSchema.parse({ ...VALID, OTHER: 'x' })).toEqual(VALID);
  });

  it.each(['SEED_ADMIN_PASSWORD', 'SEED_SHOPPER_PASSWORD'] as const)(
    'requires %s instead of falling back to a built-in one',
    (key) => {
      const env = Object.fromEntries(Object.entries(VALID).filter(([name]) => name !== key));
      expect(SeedEnvSchema.safeParse(env).success).toBe(false);
    },
  );

  it('rejects a short demo password and names it', () => {
    const result = SeedEnvSchema.safeParse({ ...VALID, SEED_SHOPPER_PASSWORD: 'short' });

    expect(result.error?.issues[0]?.message).toBe(
      'SEED_SHOPPER_PASSWORD must be at least 12 characters',
    );
  });

  it('rejects a non-Postgres DATABASE_URL', () => {
    expect(SeedEnvSchema.safeParse({ ...VALID, DATABASE_URL: 'mysql://x' }).success).toBe(false);
  });
});
