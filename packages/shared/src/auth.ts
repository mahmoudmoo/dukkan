import { z } from 'zod';

/** Password length bounds. The upper bound caps hashing cost (argon2 work grows with input). */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 80;
/** RFC 5321 caps a forward path at 256 octets including the brackets, so 254 for the address. */
export const EMAIL_MAX_LENGTH = 254;

export const RoleSchema = z.enum(['CUSTOMER', 'ADMIN']);
export type Role = z.infer<typeof RoleSchema>;

/**
 * Emails are trimmed and lower-cased before validation, so `Mona@Dukkan.test ` and
 * `mona@dukkan.test` are the same account (the database also enforces lower case).
 */
export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'emailInvalid' }).max(EMAIL_MAX_LENGTH, { error: 'emailInvalid' }));

export const NameSchema = z
  .string()
  .trim()
  .min(NAME_MIN_LENGTH, { error: 'nameTooShort' })
  .max(NAME_MAX_LENGTH, { error: 'nameTooLong' });

/** Signup password policy (Standards §10): at least 8 characters, hashed with argon2id. */
export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: 'passwordTooShort' })
  .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' });

/**
 * Body of `POST /auth/signup`. There is deliberately no `role`: Zod strips unknown keys, so a
 * client sending `role: "ADMIN"` still gets a `CUSTOMER` account (privilege escalation).
 * Error messages are i18n keys, translated by the web app.
 */
export const SignupSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
});
export type SignupInput = z.infer<typeof SignupSchema>;

/**
 * Body of `POST /auth/login`. Only presence is checked for the password: length rules belong to
 * signup, and answering "too short" at login would leak the policy for nothing.
 */
export const LoginSchema = z.object({
  email: EmailSchema,
  password: z
    .string()
    .min(1, { error: 'passwordRequired' })
    .max(PASSWORD_MAX_LENGTH, { error: 'passwordTooLong' }),
});
export type LoginInput = z.infer<typeof LoginSchema>;

/**
 * Google ID tokens are compact JWTs of roughly 1-1.5 kB; the cap keeps an attacker from making
 * the API parse megabytes before the signature check rejects them.
 */
export const GOOGLE_ID_TOKEN_MAX_LENGTH = 4096;

/**
 * Body of `POST /auth/google`. Only the Google ID token is trusted input, and only after the API
 * verified it: name and email come from the verified token, never from the client.
 */
export const GoogleSignInSchema = z.object({
  idToken: z.string().trim().min(1).max(GOOGLE_ID_TOKEN_MAX_LENGTH),
});
export type GoogleSignInInput = z.infer<typeof GoogleSignInSchema>;

/** Forgot-password links work this long; a new request makes the older unused links stop working. */
export const PASSWORD_RESET_TTL_MINUTES = 30;
/** The token is 32 random bytes in base64url (43 characters); the bounds only reject junk. */
export const PASSWORD_RESET_TOKEN_MIN_LENGTH = 32;
export const PASSWORD_RESET_TOKEN_MAX_LENGTH = 128;

/**
 * Body of `POST /auth/password-reset`. The answer is always 204, whether or not the email has an
 * account (no account enumeration); `locale` picks the email's language and the link's page.
 */
export const PasswordResetRequestSchema = z.object({
  email: EmailSchema,
  locale: z.enum(['ar', 'en']),
});
export type PasswordResetRequestInput = z.infer<typeof PasswordResetRequestSchema>;

/**
 * Body of `POST /auth/password-reset/confirm`: the token from the emailed link and the new
 * password, held to the signup policy.
 */
export const PasswordResetConfirmSchema = z.object({
  token: z
    .string()
    .trim()
    .min(PASSWORD_RESET_TOKEN_MIN_LENGTH, { error: 'resetTokenInvalid' })
    .max(PASSWORD_RESET_TOKEN_MAX_LENGTH, { error: 'resetTokenInvalid' })
    .regex(/^[\w-]+$/, { error: 'resetTokenInvalid' }),
  password: PasswordSchema,
});
export type PasswordResetConfirmInput = z.infer<typeof PasswordResetConfirmSchema>;

/** `GET /me`: the signed-in user. Never contains the password hash. */
export const MeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string(),
  role: RoleSchema,
});
export type Me = z.infer<typeof MeSchema>;

/** Response of signup, login, google and refresh: the tokens travel as cookies only. */
export const SessionSchema = z.object({ user: MeSchema });
export type Session = z.infer<typeof SessionSchema>;

/** Cookie names shared by the API (sets them) and the web middleware (checks for them). */
export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
/**
 * Non-secret hint that a refresh cookie exists. The refresh cookie is scoped to the auth routes,
 * so the web middleware cannot see it on page requests; without this hint a user whose 15-minute
 * access cookie expired would be bounced to the sign-in page although their session is still
 * valid. It grants nothing: every API call still needs a valid access token.
 */
export const SESSION_HINT_COOKIE = 'has_session';
/**
 * The guest cart cookie: the cart's random 128-bit id, nothing else. Read at sign-in so the guest
 * cart can merge into the account, then cleared.
 */
export const CART_ID_COOKIE = 'dk_cart';
