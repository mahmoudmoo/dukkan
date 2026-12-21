import { z } from 'zod';

import { isValidCorsOrigin } from '../common/http/cors-origins';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** A commit SHA or release tag; the character set keeps arbitrary text out of /health. */
const BuildId = z
  .string()
  .trim()
  .regex(/^[\w.+-]{1,64}$/, 'must be 1-64 letters, digits or . _ + -');

/**
 * The placeholder committed in `.env.example` for local development. Production refuses it, so
 * a deploy that forgot to set a real secret crashes instead of signing tokens with a public value.
 */
export const EXAMPLE_JWT_SECRET = 'local-dev-only-not-a-secret-change-me-in-prod';

/** HS256 keys shorter than the 256-bit digest weaken the signature (RFC 7518 §3.2). */
const JwtSecret = z.string().min(32, { error: 'must be at least 32 characters' });

/** `''` or absolute path segments without a trailing slash, e.g. `/api`. */
function isPathPrefix(value: string): boolean {
  if (value === '') {
    return true;
  }
  const [head, ...segments] = value.split('/');
  return head === '' && segments.every((segment) => /^[a-z0-9-]+$/.test(segment));
}

/** A comma-separated list, trimmed, empty entries dropped. */
function commaList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Every environment variable the API reads. Validated once at boot so a
 * misconfigured deploy crashes immediately instead of failing on first use. Feature issues add
 * their variables here (auth secrets, Gemini, Blob, cron) together with `.env.example`.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      )
      .pipe(
        z
          .array(
            z.string().refine(isValidCorsOrigin, {
              error:
                'must be an http(s) origin; one "*" is allowed inside the first host label only',
            }),
          )
          .min(1),
      ),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    // Connection pool of each API instance. When every connection is busy a request waits at most
    // DATABASE_POOL_TIMEOUT_MS, then gets a retryable 503 SERVICE_BUSY instead of hanging until
    // the platform kills the function (pg's own default is to wait forever).
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DATABASE_POOL_TIMEOUT_MS: z.coerce.number().int().min(1).max(60_000).default(10_000),
    // Build identifier reported by GET /health. The deploy workflow sets it to the deployed
    // commit SHA; Vercel's own Git deployments (PR previews) expose VERCEL_GIT_COMMIT_SHA.
    APP_VERSION: BuildId.optional(),
    VERCEL_GIT_COMMIT_SHA: BuildId.optional(),
    // Set to "1" by the Vercel runtime. Vercel's edge overwrites X-Forwarded-For with the real
    // client IP, so only there is it safe to trust that header for per-IP rate limits.
    VERCEL: z.string().optional(),
    // Signs access tokens (JWT HS256). Rotation: move the old value to JWT_ACCESS_SECRET_PREVIOUS
    // for 15 min (one access-token lifetime) so sessions survive the switch (docs/deploy.md).
    JWT_ACCESS_SECRET: JwtSecret,
    JWT_ACCESS_SECRET_PREVIOUS: JwtSecret.optional(),
    // Requests per minute per IP on the auth routes. 5 in production (Standards §10); raised
    // only by test harnesses whose clients all share one IP.
    AUTH_RATE_LIMIT: z.coerce.number().int().min(1).max(10_000).default(5),
    // Path prefix under which browsers reach the API. The web app proxies /api/* to it, so the
    // refresh cookie must be scoped to /api/auth to be sent back (see auth-cookies.ts).
    AUTH_COOKIE_PATH_PREFIX: z
      .string()
      .refine(isPathPrefix, { error: 'must be empty or like /api' })
      .default('/api'),
    // Accounts promoted to ADMIN when they sign in (comma-separated emails). Nobody else can ever
    // become an admin: signup always creates a CUSTOMER.
    ADMIN_EMAILS: z
      .string()
      .default('')
      .transform((value) => commaList(value.toLowerCase()))
      .pipe(z.array(z.email({ error: 'must be comma-separated email addresses' }))),
    // OAuth web client id whose Google ID tokens the API accepts as `aud`. Optional so a deploy
    // without it still boots: Google sign-in then answers 503 GOOGLE_SIGN_IN_DISABLED while email
    // sign-in keeps working.
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .regex(/^[\w.-]+\.apps\.googleusercontent\.com$/, {
        error: 'must be an OAuth client id ending in .apps.googleusercontent.com',
      })
      .optional(),
    // `fake` swaps Google's verifier for a deterministic test double (E2E, local integration).
    // Refused outside NODE_ENV=test below: in production it would accept forged tokens.
    GOOGLE_TOKEN_VERIFIER: z.enum(['google', 'fake']).default('google'),
    // Where admin product images are stored. `vercel` = Vercel Blob (needs BLOB_READ_WRITE_TOKEN);
    // `fake` = files on local disk under BLOB_LOCAL_DIR, served by the web app at /uploads (local
    // development and tests). Defaults to `vercel` in production and `fake` elsewhere.
    BLOB_PROVIDER: z.enum(['vercel', 'fake']).optional(),
    // Read-write token of the Vercel Blob store. Optional so a deploy without it still boots:
    // image upload then answers 503 UPLOADS_DISABLED while the rest of the catalog keeps working.
    BLOB_READ_WRITE_TOKEN: z.string().trim().min(1).optional(),
    // Folder the fake storage writes to, relative to the API's working directory (apps/api).
    BLOB_LOCAL_DIR: z.string().trim().min(1).default('../web/public/uploads'),
    // Which model turns product text into search vectors. `gemini` = gemini-embedding-001 (needs
    // GEMINI_API_KEY); `fake` = deterministic hashed bag-of-words for local development and every
    // test (Standards §7). Defaults to `gemini` in production and `fake` elsewhere.
    EMBEDDING_PROVIDER: z.enum(['gemini', 'fake']).optional(),
    // Google AI Studio API key. Optional so a deploy without it still boots: products then stay
    // FAILED (embedding disabled) and keyword search keeps working until the key is set.
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    // Which chat model answers the shopping assistant. `gemini` = gemini-3.8-flash (needs
    // GEMINI_API_KEY); `fake` = a rule-based stand-in for local development and E2E. Every unit
    // and integration test scripts its own fake (Standards §7). `gemini` in production, `fake`
    // elsewhere by default.
    AI_PROVIDER: z.enum(['gemini', 'fake']).optional(),
    // Gmail account that sends forgot-password emails, and an app password made for it (Google
    // account → Security → App passwords). Both optional so a deploy without them still boots:
    // reset requests then answer as usual but no email goes out (logged as a warning).
    SMTP_USER: z.email({ error: 'must be the Gmail address that sends the emails' }).optional(),
    SMTP_APP_PASSWORD: z
      .string()
      // Google shows app passwords in groups of four ("abcd efgh ijkl mnop").
      .transform((value) => value.replace(/\s+/g, ''))
      .pipe(z.string().min(1))
      .optional(),
    // The storefront's public origin, for links in emails (forgot password). Defaults to the
    // first CORS origin, which is the storefront.
    WEB_APP_URL: z.url({ protocol: /^https?$/ }).optional(),
    // Overrides the assistant's Gemini model (default gemini-3.8-flash). A comma-separated list is
    // tried in order: when one model stays busy or rate limited, the next one answers. So a model
    // Google stops serving or rate limits can be swapped with a redeploy, not a code change.
    GEMINI_CHAT_MODEL: z
      .string()
      .transform((value) => commaList(value.toLowerCase()))
      .pipe(
        z
          .array(
            z.string().regex(/^gemini-[a-z0-9.-]{1,60}$/, {
              error: 'must be Gemini model ids like gemini-3.8-flash, comma-separated',
            }),
          )
          .min(1)
          .max(4),
      )
      .optional(),
    // Upstash Redis (console.upstash.com → the database → REST API). With both set, the public
    // catalog is cached there; without them every read goes to the database.
    UPSTASH_REDIS_REST_URL: z
      .url({ protocol: /^https$/, error: 'must be the https REST URL' })
      .optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().trim().min(1).optional(),
    // Safety cap on assistant messages across all shoppers per day (each one costs model calls).
    // Past it the assistant answers 503 ASSISTANT_UNAVAILABLE and the store keeps working.
    ASSISTANT_DAILY_CAP: z.coerce.number().int().min(1).max(1_000_000).default(200),
    // Bearer token Vercel Cron sends to GET /internal/cron/daily. Optional so a deploy without it
    // still boots: the endpoint then answers 503 CRON_DISABLED and nothing is cleaned up.
    CRON_SECRET: z.string().trim().min(32, { error: 'must be at least 32 characters' }).optional(),
  })
  .superRefine((env, ctx) => {
    // Half a Redis config is a typo, not a choice: fail the deploy instead of silently not caching.
    if (
      (env.UPSTASH_REDIS_REST_URL === undefined) !==
      (env.UPSTASH_REDIS_REST_TOKEN === undefined)
    ) {
      const missing =
        env.UPSTASH_REDIS_REST_URL === undefined
          ? 'UPSTASH_REDIS_REST_URL'
          : 'UPSTASH_REDIS_REST_TOKEN';
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: 'must be set together with the other UPSTASH_REDIS_REST_* setting',
      });
    }
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET === EXAMPLE_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'is the public .env.example placeholder; generate a real secret (docs/deploy.md)',
      });
    }
    // Security: a raised limit is only for test harnesses; production keeps 5/min/IP (§10).
    if (env.NODE_ENV === 'production' && env.AUTH_RATE_LIMIT > 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_RATE_LIMIT'],
        message: 'must be at most 5 when NODE_ENV=production',
      });
    }
    // Security: the fake verifier trusts any well-formed token, i.e. anyone could sign in as
    // anyone. Only the test harnesses may turn it on; dev and production always verify for real.
    if (env.GOOGLE_TOKEN_VERIFIER === 'fake' && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_TOKEN_VERIFIER'],
        message: 'can only be "fake" when NODE_ENV=test',
      });
    }
    // The fake storage writes to the function's local disk, which Vercel discards: uploads would
    // return URLs that never resolve. Production always stores images in Vercel Blob.
    if (env.NODE_ENV === 'production' && env.BLOB_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['BLOB_PROVIDER'],
        message: 'cannot be "fake" when NODE_ENV=production',
      });
    }
    // Fake vectors only match shared words: production search would silently lose its meaning.
    if (env.NODE_ENV === 'production' && env.EMBEDDING_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMBEDDING_PROVIDER'],
        message: 'cannot be "fake" when NODE_ENV=production',
      });
    }
    // The fake assistant only echoes searches: production shoppers would get a broken helper.
    if (env.NODE_ENV === 'production' && env.AI_PROVIDER === 'fake') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'cannot be "fake" when NODE_ENV=production',
      });
    }
  })
  .transform(
    ({
      APP_VERSION,
      VERCEL_GIT_COMMIT_SHA,
      VERCEL,
      BLOB_PROVIDER,
      EMBEDDING_PROVIDER,
      AI_PROVIDER,
      ...env
    }) => ({
      ...env,
      BLOB_PROVIDER: BLOB_PROVIDER ?? (env.NODE_ENV === 'production' ? 'vercel' : 'fake'),
      EMBEDDING_PROVIDER: EMBEDDING_PROVIDER ?? (env.NODE_ENV === 'production' ? 'gemini' : 'fake'),
      AI_PROVIDER: AI_PROVIDER ?? (env.NODE_ENV === 'production' ? 'gemini' : 'fake'),
      WEB_APP_URL: (env.WEB_APP_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:3000').replace(
        /\/+$/,
        '',
      ),
      TRUST_PROXY: VERCEL === '1',
      // Undefined locally: /health then falls back to the package version.
      APP_VERSION: APP_VERSION ?? VERCEL_GIT_COMMIT_SHA,
    }),
  );

export type Env = z.infer<typeof EnvSchema>;

/**
 * `ConfigModule` validate hook.
 *
 * @throws Error listing every invalid/missing variable by name. Values are never
 * echoed back because they may be secrets that would end up in deploy logs.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${problems}`);
  }
  return result.data;
}
