# Testing

Every change ships with tests at the lowest layer that can prove it (Engineering Standards §7). No
test may reach a real AI API: `pnpm check:no-real-ai` (part of `pnpm lint`) fails CI if a test,
the E2E package or a workflow imports an AI SDK, names an AI host or sets `AI_PROVIDER` /
`EMBEDDING_PROVIDER` to anything but `fake`.

| Layer       | Tool                                  | Lives in                                     | Run locally                        |
| ----------- | ------------------------------------- | -------------------------------------------- | ---------------------------------- |
| Unit        | Jest (api), Vitest + RTL + MSW (web)  | next to the code (`*.spec.ts`, `*.test.tsx`) | `pnpm test`                        |
| Integration | Jest + Testcontainers (pgvector pg16) | `apps/api/test/**/*.int-spec.ts`             | `pnpm test:integration`            |
| End-to-end  | Playwright (Chromium) + axe           | `apps/e2e/tests/*.spec.ts`                   | `pnpm db:test:up && pnpm test:e2e` |

- **Unit** tests cover logic with no I/O. Coverage gates: api 85% lines, web 80%, shared 90%.
- **Integration** tests run the real Nest app and a real Postgres (one throwaway container per
  run, migrated once; tables are truncated before each test). Build rows with the factories in
  `apps/api/test/factories` (`createUser`, `createProduct(…, { embedding: fakeEmbedding(1) })`,
  `createCart`, `createOrder`, …). Set `TEST_DATABASE_URL` to reuse `db-test` instead of a
  container.
- **End-to-end** journeys drive the built web app and API in a browser, in both languages and at
  both viewports.

## End-to-end: how a run works

`apps/e2e/playwright.config.ts` starts the stack (`webServer`): the **built** API on `:4100` and
`next build && next start` on `:3100` (not the dev ports, so `pnpm dev` never interferes), with
`AI_PROVIDER`, `EMBEDDING_PROVIDER` and `BLOB_PROVIDER` set to `fake`. Global setup migrates and
seeds the disposable database (`db-test`, Postgres 16 + pgvector on `localhost:5433`, database
`dukkan_test`; override with `E2E_DATABASE_URL`). The seed is idempotent, so reruns need no
cleanup. `pnpm test:e2e` builds the API first through turbo; running `playwright test` directly
needs a prior `pnpm build`. First time on a machine: `pnpm --filter @dukkan/e2e install:browsers`.

Projects:

| Project      | Viewport   | Language | Runs                         |
| ------------ | ---------- | -------- | ---------------------------- |
| `api`        | —          | —        | API contract checks only     |
| `desktop-ar` | 1440 × 900 | ar (RTL) | every journey in `tests/`    |
| `desktop-en` | 1440 × 900 | en       | every journey in `tests/`    |
| `mobile-ar`  | 375 × 812  | ar (RTL) | every journey (touch, phone) |
| `mobile-en`  | 375 × 812  | en       | every journey (touch, phone) |

Run one with `pnpm --filter @dukkan/e2e exec playwright test --project=desktop-ar`, or watch with
`pnpm --filter @dukkan/e2e test:e2e:ui`.

## End-to-end: add a journey in one file

1. Create `apps/e2e/tests/<journey>.spec.ts` and import from the fixtures, not from Playwright:

   ```ts
   import { expect, test } from '../src/fixtures';

   test('a shopper adds a product to the cart', async ({ page, lang, signedInAs, a11y }) => {
     await signedInAs('shopper');
     await page.goto(`/${lang}/products/yoga-mat`);
     // ...
     await a11y.expectNoSeriousViolations(page);
   });
   ```

   `lang` says which language the project runs. Assert on copy through
   `message(lang, 'some.key')` (`src/support/messages.ts` reads `apps/web/messages/<lang>.json`)
   instead of duplicating strings. A language-independent spec (API contracts) goes in a file the
   `api` project matches (see `health.spec.ts`).

2. Put page knowledge in a page object: extend `BasePage` (`src/pages/base-page.ts`), set `path`,
   add locators and assertions, and register it as a fixture in `src/fixtures/index.ts`.
   `expectLocalized()` checks `lang` and `dir` on `<html>`.

3. Fixtures available everywhere:
   - `apiClient`: JSON client for the API under test.
   - `seedData`: the demo accounts (`admin@dukkan.test`, `shopper@dukkan.test`) with the passwords
     global setup seeded, and the catalog's size and category keys.
   - `signedInAs('shopper' | 'admin')`: signs the browser in through the web app's `/api/*` proxy,
     so the session cookies are first-party (needs the auth endpoints from DUK-6).
   - `a11y.expectNoSeriousViolations(page)`: axe with WCAG 2.1 A/AA rules; fails on serious or
     critical violations with a readable list.

4. Journeys that need the web app's `/api/*` proxy work as is: the config builds the web app with
   `NEXT_PUBLIC_API_URL=http://localhost:4100` (it is read at build time).

## When a journey fails

Failures keep a trace and a screenshot (`apps/e2e/test-results`, HTML report in
`apps/e2e/playwright-report`). CI uploads both as the `playwright-report` artifact of the `e2e`
job. Open a trace with `pnpm --filter @dukkan/e2e exec playwright show-trace <trace.zip>`, or drop
it on https://trace.playwright.dev. CI retries a failed test once; a test that only passes on retry
is reported as flaky and should be fixed, not ignored.
