# 0003. Cookie sessions, Google sign-in and admin by email

- Status: Accepted
- Date: 2026-12-16

The issue (DUK-6) named this record `0002-…`; that number was already taken by the Vercel bundling
ADR, so it is 0003. It adapts Mawid's ADRs 0003 and 0004 to Dukkan, which has one browser client and
no mobile app.

## Context

Dukkan's storefront and admin pages run in the browser. Any token that page JavaScript can read is
one XSS bug away from being stolen. Standards §10 fixes the token model:

- a 15-minute JWT access token;
- a 30-day opaque refresh token, stored hashed, rotated on every use, with reuse detection;
- roles from the database row, never from the request;
- auth routes rate limited to 5 requests per minute per IP.

Shoppers should also be able to start with "Continue with Google", and the shop owner needs an admin
account without a sign-up form that could hand out admin rights.

## Decision

### Sessions: cookies only

- `POST /auth/signup`, `/auth/login`, `/auth/google` and `/auth/refresh` answer `{ user }`. Tokens
  are never in a response body. They travel only as cookies, all `HttpOnly` and `Secure` in
  production:
  - `access_token`: `SameSite=Lax; Path=/`, 15 minutes;
  - `refresh_token`: `SameSite=Strict; Path=/api/auth`, 30 days. Stricter than the issue's `Lax`
    on purpose: only our own same-origin fetch ever sends it, and the narrow path keeps it off
    every other request;
  - `has_session=1`: a hint the web middleware reads; it grants nothing.
- The web app proxies `/api/*` to the API, so every cookie is first-party.
- `JwtAuthGuard` reads the access cookie only. An `Authorization: Bearer` header is ignored, so a
  token copied out of a cookie cannot be replayed from a script or another site.
- `OriginGuard` checks every POST, PUT, PATCH and DELETE: an allowed `Origin` (or `Referer`) is
  required, on top of `SameSite` (CSRF). There is no header that skips it.
- All tokens of one sign-in share a `familyId`. A reused (already rotated) refresh token revokes that
  family only, so a stolen token signs out the thief and the victim's one session, not every device.
  Two parallel refreshes of the same token count as reuse.
- Rate limits are counted in Postgres (`RateLimitBucket`), keyed by a hash of the IP, so every
  serverless instance shares one counter. `AUTH_RATE_LIMIT` can be raised only when
  `NODE_ENV=test` (E2E journeys share one IP).

### Google sign-in

1. The browser sends a Google ID token to `POST /auth/google`. The API verifies the RS256 signature,
   `aud` = `GOOGLE_CLIENT_ID`, `iss` and `exp` with `google-auth-library`. Name and email come from
   the verified token, never from the body.
2. Identity is Google's `sub`. Lookup order: a linked `AuthIdentity(GOOGLE, sub)`, then a user with
   the same email when `email_verified` is true (linked, password and role kept), else a new
   `CUSTOMER` with no password. An unverified email is refused with 403 `GOOGLE_EMAIL_UNVERIFIED`
   before any lookup.
3. One Google account per user: if the email's user already has a different Google identity, the
   API answers 409 `CONFLICT` and links nothing.
4. Races between two taps are settled by the unique keys on `User.email` and
   `AuthIdentity(provider, subject)`; the loser re-reads and signs into the winner's row.
5. `GOOGLE_CLIENT_ID` is optional. Without it the API boots and answers 503
   `GOOGLE_SIGN_IN_DISABLED`, so a deploy before the Google console is set up degrades instead of
   breaking.
6. Tests never call Google. Verification sits behind `GoogleTokenVerifier`; integration tests
   override it and E2E runs `GOOGLE_TOKEN_VERIFIER=fake`, which the env schema refuses unless
   `NODE_ENV=test`.

### Roles: `CUSTOMER` by default, `ADMIN` by email

- Sign-up and Google sign-in always create a `CUSTOMER`; a role in the body is ignored.
- `ADMIN_EMAILS` (comma-separated) lists the shop's admins. An account with a listed email is
  promoted to `ADMIN` in `AuthService.startSession`, before the access token is signed, so the role
  applies from that session on. Nothing else makes an admin.
- Sign-up with a listed email is refused with the same 409 `EMAIL_TAKEN` as a taken address.
  Sign-up does not prove the caller owns the address, so otherwise anyone could register the admin
  email first and be promoted. The identical answer keeps the list secret. Admin accounts therefore
  come only from the seed or from Google sign-in with a verified email.
- The role rides in the access token, so `RolesGuard` needs no database read.

### Cart merge hook

A successful sign-up, login or Google sign-in calls `CartMergeService.mergeGuestCart(userId,
dk_cart cookie)` before the cookies are set. DUK-6 shipped a no-op; DUK-10 replaced it with the
real merge (quantities add up, capped at stock and 10), after which the `dk_cart` cookie is
cleared. Cart routes use `@AllowGuest()`: a valid access token identifies the shopper, and a
request without one goes on as a guest.

## Consequences

- Good: no token is readable by page JavaScript, and one transport means one code path and one set
  of tests.
- Good: admin rights cannot be claimed through any public form.
- Bad: a role change (promotion, or removal from `ADMIN_EMAILS`) takes effect at the next sign-in
  or refresh, so up to 15 minutes late. Removing an email from `ADMIN_EMAILS` does not demote an
  existing admin; that needs a database update.
- Bad (known limitation): pre-account hijacking. Someone can sign up with a victim's email before the
  victim does, since sign-up sends no verification mail. If the victim later uses Google with that
  verified email, Google is linked to the attacker's account, and the attacker's password still
  works. Fix with email verification (or by refusing to link Google to a never-verified password
  account) when Dukkan sends mail. Admin emails are not exposed to this, because sign-up refuses
  them.
- Bad: a user whose Google email changes keeps signing into the same account (by `sub`), but the
  Dukkan email is not updated.

## Alternatives considered

- **Bearer tokens in `localStorage`:** any XSS steals sessions. Rejected by Standards §10.
- **An `isAdmin` flag set by a hidden route or the first sign-up:** a race any visitor could win.
- **OAuth authorization-code flow on the server:** a client secret and redirects for no gain; we
  need identity only.
