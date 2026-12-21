import { EXAMPLE_JWT_SECRET, EnvSchema, validateEnv } from './env.schema';

const SECRET = 'a'.repeat(32);

const validEnv = {
  NODE_ENV: 'production',
  API_PORT: '4000',
  CORS_ORIGINS: 'http://localhost:3000, https://app.dukkan.test',
  LOG_LEVEL: 'warn',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/dukkan',
  JWT_ACCESS_SECRET: SECRET,
};

describe('validateEnv', () => {
  it('parses a valid environment into typed values', () => {
    expect(validateEnv(validEnv)).toEqual({
      NODE_ENV: 'production',
      API_PORT: 4000,
      CORS_ORIGINS: ['http://localhost:3000', 'https://app.dukkan.test'],
      LOG_LEVEL: 'warn',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/dukkan',
      DATABASE_POOL_MAX: 10,
      DATABASE_POOL_TIMEOUT_MS: 10_000,
      APP_VERSION: undefined,
      TRUST_PROXY: false,
      JWT_ACCESS_SECRET: SECRET,
      AUTH_RATE_LIMIT: 5,
      AUTH_COOKIE_PATH_PREFIX: '/api',
      ADMIN_EMAILS: [],
      GOOGLE_TOKEN_VERIFIER: 'google',
      BLOB_PROVIDER: 'vercel',
      BLOB_LOCAL_DIR: '../web/public/uploads',
      EMBEDDING_PROVIDER: 'gemini',
      AI_PROVIDER: 'gemini',
      ASSISTANT_DAILY_CAP: 200,
      WEB_APP_URL: 'http://localhost:3000',
    });
  });

  it('links emails to WEB_APP_URL, else the first CORS origin, without a trailing slash', () => {
    expect(validateEnv({ ...validEnv, WEB_APP_URL: 'https://shop.example/' }).WEB_APP_URL).toBe(
      'https://shop.example',
    );
    expect(validateEnv({ ...validEnv, CORS_ORIGINS: 'https://a.example' }).WEB_APP_URL).toBe(
      'https://a.example',
    );
    expect(() => validateEnv({ ...validEnv, WEB_APP_URL: 'javascript:alert(1)' })).toThrow(
      'WEB_APP_URL',
    );
  });

  it('takes Gemini chat model ids, one or a list, and refuses anything else', () => {
    const models = (value: string) =>
      validateEnv({ ...validEnv, GEMINI_CHAT_MODEL: value }).GEMINI_CHAT_MODEL;

    expect(models('gemini-3.1-flash-lite')).toEqual(['gemini-3.1-flash-lite']);
    expect(models(' gemini-3.1-flash-lite , Gemini-3.8-flash ')).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
    ]);
    for (const bad of [
      '../evil',
      'gemini-a,../evil',
      ',',
      'gemini-a,gemini-b,gemini-c,gemini-d,gemini-e',
    ]) {
      expect(() => validateEnv({ ...validEnv, GEMINI_CHAT_MODEL: bad })).toThrow(
        'GEMINI_CHAT_MODEL',
      );
    }
  });

  it('takes the Upstash REST URL and token only together, and only an https URL', () => {
    const upstash = {
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
    };
    expect(validateEnv({ ...validEnv, ...upstash })).toMatchObject(upstash);
    expect(() =>
      validateEnv({ ...validEnv, UPSTASH_REDIS_REST_URL: upstash.UPSTASH_REDIS_REST_URL }),
    ).toThrow('UPSTASH_REDIS_REST_TOKEN');
    expect(() =>
      validateEnv({ ...validEnv, UPSTASH_REDIS_REST_TOKEN: upstash.UPSTASH_REDIS_REST_TOKEN }),
    ).toThrow('UPSTASH_REDIS_REST_URL');
    expect(() =>
      validateEnv({
        ...validEnv,
        ...upstash,
        UPSTASH_REDIS_REST_URL: 'redis://example.upstash.io',
      }),
    ).toThrow('UPSTASH_REDIS_REST_URL');
  });

  it('strips the spaces Google shows inside a Gmail app password', () => {
    const env = validateEnv({
      ...validEnv,
      SMTP_USER: 'owner@gmail.com',
      SMTP_APP_PASSWORD: 'abcd efgh ijkl mnop',
    });
    expect(env.SMTP_APP_PASSWORD).toBe('abcdefghijklmnop');
    expect(() => validateEnv({ ...validEnv, SMTP_USER: 'not-an-email' })).toThrow('SMTP_USER');
  });

  it('applies defaults for optional variables', () => {
    const env = validateEnv({
      CORS_ORIGINS: 'http://localhost:3000',
      DATABASE_URL: 'postgres://localhost/dukkan',
      JWT_ACCESS_SECRET: SECRET,
    });

    expect(env).toMatchObject({ NODE_ENV: 'development', API_PORT: 4000, LOG_LEVEL: 'info' });
  });

  describe('database pool', () => {
    it('parses a custom pool size and wait', () => {
      expect(
        validateEnv({ ...validEnv, DATABASE_POOL_MAX: '3', DATABASE_POOL_TIMEOUT_MS: '250' }),
      ).toMatchObject({ DATABASE_POOL_MAX: 3, DATABASE_POOL_TIMEOUT_MS: 250 });
    });

    it.each([
      ['DATABASE_POOL_MAX', '0'],
      ['DATABASE_POOL_MAX', 'many'],
      ['DATABASE_POOL_TIMEOUT_MS', '0'],
      ['DATABASE_POOL_TIMEOUT_MS', '120000'],
    ])('rejects %s=%s', (key, value) => {
      expect(() => validateEnv({ ...validEnv, [key]: value })).toThrow(key);
    });
  });

  describe('APP_VERSION', () => {
    const sha = '9ffba022330a7801676a3b550d8517300969d15e';

    it('uses APP_VERSION when set', () => {
      expect(
        validateEnv({ ...validEnv, APP_VERSION: sha, VERCEL_GIT_COMMIT_SHA: 'other' }).APP_VERSION,
      ).toBe(sha);
    });

    it("falls back to Vercel's VERCEL_GIT_COMMIT_SHA", () => {
      expect(validateEnv({ ...validEnv, VERCEL_GIT_COMMIT_SHA: sha }).APP_VERSION).toBe(sha);
    });

    it('stays undefined when neither is set', () => {
      expect(validateEnv(validEnv).APP_VERSION).toBeUndefined();
    });

    it.each(['', 'has spaces', '<script>', 'x'.repeat(65)])('rejects %j', (value) => {
      expect(() => validateEnv({ ...validEnv, APP_VERSION: value })).toThrow(/APP_VERSION/);
    });
  });

  it('trusts proxy headers only on the Vercel runtime', () => {
    expect(validateEnv({ ...validEnv, VERCEL: '1' }).TRUST_PROXY).toBe(true);
    expect(validateEnv(validEnv).TRUST_PROXY).toBe(false);
  });

  it('accepts a Vercel preview wildcard in CORS_ORIGINS', () => {
    const env = validateEnv({
      ...validEnv,
      CORS_ORIGINS: 'https://dukkan-web.vercel.app,https://dukkan-web-*-team.vercel.app',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://dukkan-web.vercel.app',
      'https://dukkan-web-*-team.vercel.app',
    ]);
  });

  it('throws naming DATABASE_URL when it is missing', () => {
    const withoutDb: Partial<typeof validEnv> = { ...validEnv };
    delete withoutDb.DATABASE_URL;

    expect(() => validateEnv(withoutDb)).toThrow(/DATABASE_URL/);
  });

  it('never echoes secret values in the error message', () => {
    const invalid = { ...validEnv, DATABASE_URL: 'mysql://root:SuperSecret@db/prod' };

    expect(() => validateEnv(invalid)).toThrow(/DATABASE_URL/);
    expect(() => validateEnv(invalid)).not.toThrow(/SuperSecret/);
  });

  it.each([
    ['API_PORT', { API_PORT: '70000' }],
    ['API_PORT', { API_PORT: 'abc' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'not-a-url' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: ' , ' }],
    ['CORS_ORIGINS', { CORS_ORIGINS: 'https://*.vercel.app' }],
    ['LOG_LEVEL', { LOG_LEVEL: 'verbose' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
  ])('rejects an invalid %s', (name, override) => {
    expect(() => validateEnv({ ...validEnv, ...override })).toThrow(name);
  });

  describe('auth', () => {
    it('requires JWT_ACCESS_SECRET of at least 32 characters, also for the previous one', () => {
      const withoutSecret: Partial<typeof validEnv> = { ...validEnv };
      delete withoutSecret.JWT_ACCESS_SECRET;

      expect(() => validateEnv(withoutSecret)).toThrow(/JWT_ACCESS_SECRET/);
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET: 'short' })).toThrow(
        /JWT_ACCESS_SECRET: must be at least 32 characters/,
      );
      expect(() => validateEnv({ ...validEnv, JWT_ACCESS_SECRET_PREVIOUS: 'short' })).toThrow(
        /JWT_ACCESS_SECRET_PREVIOUS/,
      );
    });

    it('refuses the .env.example secret in production only, without echoing it', () => {
      const example = { ...validEnv, JWT_ACCESS_SECRET: EXAMPLE_JWT_SECRET };

      expect(() => validateEnv(example)).toThrow(/JWT_ACCESS_SECRET: is the public/);
      expect(() => validateEnv(example)).not.toThrow(EXAMPLE_JWT_SECRET);
      expect(validateEnv({ ...example, NODE_ENV: 'development' }).JWT_ACCESS_SECRET).toBe(
        EXAMPLE_JWT_SECRET,
      );
    });

    it('caps AUTH_RATE_LIMIT at 5 in production and lets test harnesses raise it', () => {
      expect(() => validateEnv({ ...validEnv, AUTH_RATE_LIMIT: '6' })).toThrow(
        /AUTH_RATE_LIMIT: must be at most 5/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'test', AUTH_RATE_LIMIT: '1000' }).AUTH_RATE_LIMIT,
      ).toBe(1000);
    });

    it.each(['', '/api', '/v1/api'])('accepts AUTH_COOKIE_PATH_PREFIX=%j', (value) => {
      expect(
        validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: value }).AUTH_COOKIE_PATH_PREFIX,
      ).toBe(value);
    });

    it.each(['api', '/api/', '/API', '/a b'])('rejects AUTH_COOKIE_PATH_PREFIX=%j', (value) => {
      expect(() => validateEnv({ ...validEnv, AUTH_COOKIE_PATH_PREFIX: value })).toThrow(
        /AUTH_COOKIE_PATH_PREFIX/,
      );
    });

    it('parses ADMIN_EMAILS into a lower-cased list', () => {
      expect(
        validateEnv({ ...validEnv, ADMIN_EMAILS: ' Owner@Dukkan.test, ,ops@dukkan.test ' })
          .ADMIN_EMAILS,
      ).toEqual(['owner@dukkan.test', 'ops@dukkan.test']);
    });

    it('rejects ADMIN_EMAILS that are not emails', () => {
      expect(() => validateEnv({ ...validEnv, ADMIN_EMAILS: 'owner, ops@dukkan.test' })).toThrow(
        /ADMIN_EMAILS/,
      );
    });

    it('accepts a Google OAuth client id and rejects anything else', () => {
      const id = '123-abc.apps.googleusercontent.com';

      expect(validateEnv({ ...validEnv, GOOGLE_CLIENT_ID: id }).GOOGLE_CLIENT_ID).toBe(id);
      expect(() => validateEnv({ ...validEnv, GOOGLE_CLIENT_ID: 'not-a-client-id' })).toThrow(
        /GOOGLE_CLIENT_ID/,
      );
    });

    it('allows the fake Google verifier only when NODE_ENV=test', () => {
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'test', GOOGLE_TOKEN_VERIFIER: 'fake' })
          .GOOGLE_TOKEN_VERIFIER,
      ).toBe('fake');
      for (const NODE_ENV of ['production', 'development']) {
        expect(() => validateEnv({ ...validEnv, NODE_ENV, GOOGLE_TOKEN_VERIFIER: 'fake' })).toThrow(
          /GOOGLE_TOKEN_VERIFIER: can only be "fake"/,
        );
      }
    });
  });

  describe('image storage', () => {
    it('defaults to Vercel Blob in production and the local fake elsewhere', () => {
      expect(validateEnv(validEnv).BLOB_PROVIDER).toBe('vercel');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'development' }).BLOB_PROVIDER).toBe('fake');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'test' }).BLOB_PROVIDER).toBe('fake');
    });

    it('refuses the fake storage in production only', () => {
      expect(() => validateEnv({ ...validEnv, BLOB_PROVIDER: 'fake' })).toThrow(/BLOB_PROVIDER/);
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'development', BLOB_PROVIDER: 'vercel' })
          .BLOB_PROVIDER,
      ).toBe('vercel');
    });

    it('keeps the Blob token optional and never echoes it', () => {
      expect(validateEnv(validEnv).BLOB_READ_WRITE_TOKEN).toBeUndefined();
      expect(
        validateEnv({ ...validEnv, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_x' })
          .BLOB_READ_WRITE_TOKEN,
      ).toBe('vercel_blob_rw_x');
      const invalid = {
        ...validEnv,
        BLOB_PROVIDER: 'fake',
        BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_secret',
      };
      expect(() => validateEnv(invalid)).toThrow(/BLOB_PROVIDER/);
      expect(() => validateEnv(invalid)).not.toThrow(/vercel_blob_rw_secret/);
    });
  });

  describe('embeddings', () => {
    it('defaults to Gemini in production and the deterministic fake elsewhere', () => {
      expect(validateEnv(validEnv).EMBEDDING_PROVIDER).toBe('gemini');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'development' }).EMBEDDING_PROVIDER).toBe('fake');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'test' }).EMBEDDING_PROVIDER).toBe('fake');
    });

    it('refuses the fake embeddings in production only', () => {
      expect(() => validateEnv({ ...validEnv, EMBEDDING_PROVIDER: 'fake' })).toThrow(
        /EMBEDDING_PROVIDER: cannot be "fake"/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'development', EMBEDDING_PROVIDER: 'gemini' })
          .EMBEDDING_PROVIDER,
      ).toBe('gemini');
    });

    it('keeps the Gemini key optional and never echoes it', () => {
      expect(validateEnv(validEnv).GEMINI_API_KEY).toBeUndefined();
      expect(validateEnv({ ...validEnv, GEMINI_API_KEY: 'gemini-test-key' }).GEMINI_API_KEY).toBe(
        'gemini-test-key',
      );
      const invalid = { ...validEnv, EMBEDDING_PROVIDER: 'fake', GEMINI_API_KEY: 'gemini-secret' };
      expect(() => validateEnv(invalid)).not.toThrow(/gemini-secret/);
    });
  });

  describe('assistant', () => {
    it('defaults to the Gemini chat model in production and the fake elsewhere', () => {
      expect(validateEnv(validEnv).AI_PROVIDER).toBe('gemini');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'development' }).AI_PROVIDER).toBe('fake');
      expect(validateEnv({ ...validEnv, NODE_ENV: 'test' }).AI_PROVIDER).toBe('fake');
    });

    it('refuses the fake assistant in production only', () => {
      expect(() => validateEnv({ ...validEnv, AI_PROVIDER: 'fake' })).toThrow(
        /AI_PROVIDER: cannot be "fake"/,
      );
      expect(
        validateEnv({ ...validEnv, NODE_ENV: 'development', AI_PROVIDER: 'gemini' }).AI_PROVIDER,
      ).toBe('gemini');
    });

    it('reads the daily cap and refuses a cap below 1', () => {
      expect(validateEnv({ ...validEnv, ASSISTANT_DAILY_CAP: '50' }).ASSISTANT_DAILY_CAP).toBe(50);
      expect(() => validateEnv({ ...validEnv, ASSISTANT_DAILY_CAP: '0' })).toThrow(
        /ASSISTANT_DAILY_CAP/,
      );
    });

    it('leaves the cron secret unset by default and refuses a short one', () => {
      expect(validateEnv(validEnv).CRON_SECRET).toBeUndefined();
      const secret = 'c'.repeat(32);
      expect(validateEnv({ ...validEnv, CRON_SECRET: secret }).CRON_SECRET).toBe(secret);
      expect(() => validateEnv({ ...validEnv, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
    });
  });

  it('exposes the schema for reuse', () => {
    expect(EnvSchema.safeParse(validEnv).success).toBe(true);
  });
});
