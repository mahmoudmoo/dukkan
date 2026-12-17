/**
 * Paths pino replaces with `[Redacted]` before a log line is written.
 *
 * Threat: logs are shipped to third-party log storage and read by more people
 * than the database. Credentials (auth headers, cookies, passwords) and PII
 * (emails, phones, delivery addresses) must never reach them — Engineering Standards §10.
 */
const SENSITIVE_KEYS = [
  'email',
  'phone',
  // Checkout delivery details (orders module).
  'address',
  'password',
  'passwordHash',
  'authorization',
  'cookie',
  'set-cookie',
  // Session tokens (auth module): raw values, cookie names and DTO field names.
  'accessToken',
  'refreshToken',
  'access_token',
  'refresh_token',
  'token',
  'tokenHash',
  // Test-card details at checkout (orders module): never logged, never stored.
  'cardNumber',
  'cvc',
] as const;

/**
 * Card fields are also redacted one level deeper, where a logged request body puts them
 * (`req.body.payment.cardNumber`).
 */
const CARD_KEYS = ['cardNumber', 'cvc'] as const;

export const REDACTED = '[Redacted]';

export const REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS.flatMap((key) => {
    const k = key.includes('-') ? `["${key}"]` : key;
    const dot = key.includes('-') ? '' : '.';
    return [k, `*${dot}${k}`, `*.*${dot}${k}`];
  }),
  ...CARD_KEYS.map((key) => `*.*.*.${key}`),
];

export const redactOptions = { paths: REDACT_PATHS, censor: REDACTED } as const;
