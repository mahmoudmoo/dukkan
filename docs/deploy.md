# Deployment

Implements [Engineering Standards §9](ENGINEERING.md). Merging to `main` deploys everything; nothing
reaches production any other way.

| What          | Where                                                                                     | Live URL                                                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| API (NestJS)  | Vercel project `dukkan-api`, root `apps/api` (one function)                               | https://dukkan-api.vercel.app — [`/health`](https://dukkan-api.vercel.app/health)                                                 |
| Web (Next.js) | Vercel project `dukkan-web`, root `apps/web`                                              | https://dukkan-web-three.vercel.app ([ar](https://dukkan-web-three.vercel.app/ar) · [en](https://dukkan-web-three.vercel.app/en)) |
| Database      | Neon project `dukkan`, region Frankfurt (`fra1` functions next to it), `vector` extension | —                                                                                                                                 |

If Vercel gives a project another domain (the name was taken), set the repository **variables**
`API_URL` and `WEB_URL` (Settings → Secrets and variables → Actions → Variables) and update this table,
the README and `DEFAULT_SITE_URL` in `apps/web/src/lib/site-url.ts`.

## Environments

| Environment    | Triggered by                                                         | Database           |
| -------------- | -------------------------------------------------------------------- | ------------------ |
| **Production** | `.github/workflows/deploy.yml` after CI is green on a push to `main` | Neon `main` branch |
| **Preview**    | Vercel's Git integration, on pushes to PR branches — **web only**    | none               |
| **Local**      | `pnpm dev`                                                           | Docker `db`        |

Each app's `vercel.json` decides which Git pushes Vercel builds on its own:

| Project      | `git.deploymentEnabled` | Why                                                                                                                                                                        |
| ------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dukkan-web` | `{ "main": false }`     | `main` never builds on its own; PR branches get a Preview URL. A preview is the UI only: without a Preview `NEXT_PUBLIC_API_URL` its `/api/*` proxy points at `localhost`. |
| `dukkan-api` | `false`                 | No Git builds at all. A preview API would need its own database; pointing it at production Neon would let unreviewed code write production data.                           |

Production therefore only comes from `deploy.yml`, which runs **after** the `CI` workflow concluded
with `success` for that exact commit. A red CI on `main` produces a skipped `Deploy` run.

## The deploy workflow

`.github/workflows/deploy.yml`, one job `deploy` (GitHub environment `production`, serialized with
`concurrency: deploy-production` and never cancelled half-way through a migration):

1. **Gate.** Trigger `workflow_run` of `CI` (`completed`). Runs only if that run concluded `success`
   and was a `push` to `main` in this repository. `workflow_dispatch` re-deploys `main` by hand
   (refused on other branches).
2. **Checkout** the exact `head_sha` CI tested, install from the lockfile.
3. **Migrate.** `pnpm --filter @dukkan/api db:migrate` (`prisma migrate deploy`) with `DIRECT_URL`.
   Only the database steps see `DIRECT_URL`.
4. **Seed (first deploy only).** When run by hand with `seed: true`, `pnpm --filter @dukkan/api db:seed`
   creates the demo catalog, the admin and the shopper. It is idempotent (existing rows are left
   alone) and refuses to run without `SEED_ADMIN_PASSWORD` and `SEED_SHOPPER_PASSWORD`.
5. **Embed.** `pnpm --filter @dukkan/api embed:backfill` gives every `PENDING` or `FAILED` product its
   search vector (all 13 seeded products on the first deploy). It skips itself until the
   `GEMINI_API_KEY` secret is set, and a product that still fails stays `FAILED` without stopping the
   deploy (`continue-on-error`); an admin can retry with `POST /admin/products/reindex`.
6. **API.** `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod --env APP_VERSION=<sha>`
   (region `fra1`, set in `apps/api/vercel.json`).
7. **API smoke tests.** `scripts/wait-for-health.mjs` polls `/health` every 10 s until it answers 200
   **and** `version` equals the deployed SHA (fails after 10 minutes). Then `GET /health/ready` must
   answer 200, which proves the new build reaches Neon through the pooled URL.
8. **Web.** The same three Vercel commands for `dukkan-web`, then `/ar` and `/en` must answer 200 with
   `<html lang="ar" dir="rtl">` and `<html lang="en" dir="ltr">`.
9. **Assistant smoke test.** One `POST /assistant/messages` ("Hi, what do you sell?") must answer
   200 with a reply. It catches a chat model Google stopped serving, a rejected key or a missing
   `GEMINI_API_KEY` before a shopper sees "assistant unavailable". It costs one model call a deploy.

To require a manual approval before each release: Settings → Environments → `production` →
Required reviewers. The secrets below can also move into that environment so only this job can read
them.

## First-time setup (Mahmoud)

Only the repository owner does this; nobody else ever sees the values.

1. **Neon.** console.neon.tech → New project `dukkan`, Postgres 16+, region **AWS Europe Central 1
   (Frankfurt)**. Dashboard → Connect: copy the **pooled** connection string (host contains
   `-pooler`) and the **direct** one (toggle "Connection pooling" off). Both end in `?sslmode=require`.
   The first migration runs `CREATE EXTENSION vector` and `pg_trgm` itself; Neon allows both.
2. **Vercel projects.** vercel.com → Add New → Project → import `mahmoudmoo/dukkan` twice:
   - `dukkan-api`: Root Directory `apps/api`, Framework Preset **NestJS** (the build command and
     output come from `apps/api/vercel.json`).
   - `dukkan-web`: Root Directory `apps/web`, Framework Preset **Next.js**.
     For each, Settings → General → Node.js Version **22.x**. The first import may start a build; it can
     fail or be cancelled, the workflow does the real deploys.
3. **Vercel environment variables** (each project → Settings → Environment Variables → Production),
   see the tables below.
4. **GitHub secrets** (repository → Settings → Secrets and variables → Actions → New repository
   secret), see the table below.
5. **First deploy.** Actions → Deploy → Run workflow on `main` with **Seed the demo store** ticked.
   Later deploys happen on every merge with no seed.

## Environment variables

Values are never committed. [`.env.example`](../.env.example) documents every variable with a safe
local default.

### Vercel — `dukkan-api` (Production; mark secrets _Sensitive_)

| Variable                                         | Value / notes                                                                                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                       | `production`                                                                                                                                                                                                  |
| `LOG_LEVEL`                                      | `info`                                                                                                                                                                                                        |
| `DATABASE_URL`                                   | **Secret.** Neon **pooled** connection string. The app never uses the direct URL.                                                                                                                             |
| `CORS_ORIGINS`                                   | `https://dukkan-web-three.vercel.app` (the web origin). Exact origins only.                                                                                                                                   |
| `DATABASE_POOL_MAX` / `DATABASE_POOL_TIMEOUT_MS` | Not set: 10 connections per instance, and a request waits at most 10 s for one before a retryable 503 `SERVICE_BUSY`.                                                                                         |
| `APP_VERSION`                                    | **Not set in the dashboard.** The workflow passes the commit SHA per deployment (`--env`).                                                                                                                    |
| `JWT_ACCESS_SECRET`                              | **Secret.** Signs session tokens. Generate with `openssl rand -base64 48`; at least 32 characters.                                                                                                            |
| `ADMIN_EMAILS`                                   | Comma-separated emails that become `ADMIN` when they sign in, e.g. `admin@dukkan.test`. Not a secret, but keep it private: sign-up refuses these addresses.                                                   |
| `GOOGLE_CLIENT_ID`                               | Optional. OAuth **web** client id (`….apps.googleusercontent.com`). Unset: Google sign-in answers 503, email sign-in still works.                                                                             |
| `BLOB_READ_WRITE_TOKEN`                          | **Secret**, optional. Token of a Vercel Blob store (Storage → Blob). Unset: admin image uploads answer 503.                                                                                                   |
| `GEMINI_API_KEY`                                 | **Secret**, optional. Google AI Studio key for `gemini-embedding-001` and the assistant. Unset: products stay `FAILED` and the assistant answers 503.                                                         |
| `GEMINI_CHAT_MODEL`                              | Optional. The assistant's Gemini model id, or a comma-separated list (up to 4) tried in order when one stays busy or rate limited, like `gemini-3.1-flash-lite,gemini-3.8-flash`. Default `gemini-3.8-flash`. |
| `EMBEDDING_PROVIDER` / `AI_PROVIDER`             | Not set: production always uses `gemini` (`fake` is refused there).                                                                                                                                           |
| `ASSISTANT_DAILY_CAP`                            | Optional. Assistant messages per 24 hours for the whole shop (default 200); past it the assistant answers 503.                                                                                                |
| `JWT_ACCESS_SECRET_PREVIOUS`                     | Only during a rotation (see below).                                                                                                                                                                           |
| `CRON_SECRET`                                    | **Secret.** Generate with `openssl rand -base64 48`. Vercel Cron sends it to `/internal/cron/daily`. Unset: the endpoint answers 503 and nothing is cleaned.                                                  |
| `UPSTASH_REDIS_REST_URL`                         | Optional. The REST URL of the Upstash Redis database (console.upstash.com → the database → REST API). With the token, the public catalog is cached there; set both or neither.                                |
| `UPSTASH_REDIS_REST_TOKEN`                       | **Secret.** The REST token from the same page. Mark it Sensitive in Vercel.                                                                                                                                   |
| `SMTP_USER`                                      | Optional. The Gmail address that sends forgot-password emails.                                                                                                                                                |
| `SMTP_APP_PASSWORD`                              | **Secret**, optional. A Gmail app password for `SMTP_USER` (Google account → Security → 2-Step Verification → App passwords). Unset: reset requests answer as usual but no email goes out.                    |
| `WEB_APP_URL`                                    | Optional. The storefront origin used in emailed links. Defaults to the first `CORS_ORIGINS` entry.                                                                                                            |

`VERCEL=1` is set by Vercel and makes the API
trust `X-Forwarded-For`. `API_PORT` is ignored on Vercel.

### Vercel — `dukkan-web` (Production)

| Variable                       | Value / notes                                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`          | `https://dukkan-api.vercel.app` — destination of the `/api/*` proxy, baked in at build time. A plain variable, never _Sensitive_ (sensitive values are not available to `vercel build`). |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Optional. The same Google OAuth client id as the API's `GOOGLE_CLIENT_ID`; shows the Google button on the sign-in pages. Unset: email and password only.                                 |
| `NEXT_PUBLIC_SITE_URL`         | Optional, leave unset unless the domain differs from `https://dukkan-web-three.vercel.app` (Vercel gave this name because `dukkan-web.vercel.app` was taken).                            |

### GitHub — repository secrets

| Secret                  | Used by                      | How to get it                                                                   |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| `VERCEL_TOKEN`          | `deploy.yml` (Vercel CLI)    | Vercel → Account Settings → Tokens (scope: the account that owns both projects) |
| `VERCEL_ORG_ID`         | `deploy.yml`                 | Vercel → Settings → General → Team ID (or User ID on a personal account)        |
| `VERCEL_PROJECT_ID_API` | `deploy.yml`                 | `dukkan-api` → Settings → General → Project ID                                  |
| `VERCEL_PROJECT_ID_WEB` | `deploy.yml`                 | `dukkan-web` → Settings → General → Project ID                                  |
| `DIRECT_URL`            | `deploy.yml`, database steps | Neon → Connect → **direct** (un-pooled) connection string                       |
| `SEED_ADMIN_PASSWORD`   | `deploy.yml`, seed step only | Choose one, at least 12 characters. Password of `admin@dukkan.test`.            |
| `SEED_SHOPPER_PASSWORD` | `deploy.yml`, seed step only | Choose one, at least 12 characters. Password of `shopper@dukkan.test`.          |
| `GEMINI_API_KEY`        | `deploy.yml`, embed step     | The same key as the API's `GEMINI_API_KEY`. Unset: the step skips itself.       |

CI on pull requests uses none of these.

## Serverless constraints (API on Vercel)

The Nest app runs as a single Vercel Function. `apps/api/vercel.json` runs the API's Turborepo build
(`@dukkan/shared`, then `nest build`, then `scripts/bundle-function.mjs`) and sets
`"outputDirectory": "dist/function"`, so the NestJS preset takes the bundled `dist/function/main.cjs`
as the entrypoint. Why: [ADR 0002](adr/0002-bundle-api-function-for-vercel.md).

- **No `require(esm)` inside the function.** CI's `build` job runs
  `pnpm --filter @dukkan/api smoke:function`, which boots the bundle with
  `--no-experimental-require-module`. A new ESM-only dependency must be inlined (the default), not
  added to `EXTERNAL`.
- **Request body limit: 4.5 MB** per request (Vercel platform limit).
- **No in-memory state across requests.** Rate limits, sessions and caches live in Postgres or cookies.
- **Work after the response** (embedding a saved product) runs in an in-process queue kept alive with
  `waitUntil()` from `@vercel/functions`; it is lost if the instance dies first, and the product then
  stays `PENDING` until the next backfill or admin reindex.
- **Database connections:** the Neon pooled URL; migrations need the direct URL.
- **Cold starts:** the first request after idle boots Nest (~1–2 s); a cold Neon compute adds a few
  seconds more.

## Sessions across Vercel projects

Web and API are different sites (`vercel.app` is on the Public Suffix List), so the web app proxies
`/api/*` → API (`rewrites` in `apps/web/next.config.ts`). The browser only talks to the web origin and
session cookies are first-party there. The refresh cookie is scoped to `/api/auth`, the path the
browser sees through the proxy (`AUTH_COOKIE_PATH_PREFIX`, default `/api`). Design:
[ADR 0003](adr/0003-cookie-sessions-and-google-sign-in.md).

## Rollback

- **Code:** project → Deployments → last good production deployment → **Instant Rollback** (or
  `vercel rollback`). Do it per project, then revert the bad commit on `main` through a PR. After a
  rollback Vercel stops assigning the production domain to new deployments until you promote one (or
  **Undo Rollback**); until then `deploy.yml` still deploys, but its health check times out.
- **Database:** migrations are not rolled back automatically. Write them expand → migrate → contract so
  the previous API version keeps working against the new schema. If a migration is wrong, fix forward;
  for data loss, use Neon's point-in-time restore.

## Secret rotation

Env var changes apply only to new deployments: after each change run Actions → Deploy → Run workflow
on `main`.

1. **Neon password:** Neon → Roles → reset password. Update `DATABASE_URL` in Vercel `dukkan-api` and
   `DIRECT_URL` in GitHub, then redeploy.
2. **Vercel token:** create a new token, update `VERCEL_TOKEN`, run the Deploy workflow once, then
   delete the old token.
3. **Seed passwords:** they only matter when seeding. Changing them does not change existing accounts.
4. **`JWT_ACCESS_SECRET`:** copy the current value into `JWT_ACCESS_SECRET_PREVIOUS`, set a new
   `JWT_ACCESS_SECRET`, redeploy. Tokens signed with either key are accepted, so nobody is signed
   out. After 15 minutes (one access-token lifetime) delete `JWT_ACCESS_SECRET_PREVIOUS` and redeploy.
   If the old secret leaked, skip the overlap: everyone's access token dies at once and is renewed by
   the refresh cookie, which the JWT secret does not sign.

If a secret leaked into Git history: rotate it first; gitleaks in CI blocks new leaks.

## Verifying a release

```sh
curl -s https://dukkan-api.vercel.app/health         # {"status":"ok","version":"<merge commit sha>",...}
curl -s https://dukkan-api.vercel.app/health/ready   # 200 when Neon is reachable, 503 otherwise
gh run list --workflow=deploy.yml --limit 5          # success after green CI, skipped after red CI
```
