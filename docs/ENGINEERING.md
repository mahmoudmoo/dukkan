# Dukkan — Engineering Standards

These rules apply to **every** Linear issue and every pull request. An issue is not done until everything here that applies to it is true. If an issue's own "Definition of Done" is stricter, the issue wins.

---

## 1. Product in one paragraph

Dukkan (دكّان) is a bilingual online store (**Arabic RTL + English**). Shoppers browse a catalog, open product pages, fill a cart **without signing in**, and sign in (email or Google) only at checkout. Search is **semantic**: products are embedded with Gemini and stored in Postgres **pgvector**, so "حاجة للجيم" or "gift for a coffee lover" finds the right products even when no word matches. An **AI shopping assistant** (chat drawer on every page) recommends real products from the catalog using tools; it **never** changes the cart by itself — every add becomes a _pending action_ the shopper confirms with a tap. Store admins manage products (each save re-embeds the product) and orders (New → Shipped → Delivered) in an **admin dashboard** inside the same Next.js app.

- **Approved prototype (source of truth for UI):** https://claude.ai/artifact/EZgHGMjv2Dt7kYGxWeY11G — two artboards: the storefront (customer) and the admin dashboard. Press Play; switch عربي / English in the header.
- **Screens:** embedded in each Linear issue and saved under `docs/design/` (`s-*` = storefront, `a-*` = admin, `-ar` / `-en`, `-mobile` = 390 px). The prototype's own source is in `docs/design/prototype/*.dc.html` for exact copy, colors and spacing; its product photos are in `docs/design/photos/` (see `docs/design/photos/CREDITS.md`).
- **Sister projects:** Mawid (`mahmoudmoo/mawid`, local `C:\Users\mahmo\Projects\mawid`) and DocuBot (`mahmoudmoo/docubot`). Dukkan **reuses their foundations** (monorepo config, CI, auth, config/validation/logging, i18n/RTL, Playwright harness, Vercel bundling and deploy workflow, AI provider layer, pending-action pattern). Copy and adapt from Mawid first — don't reinvent — and keep the same quality bar.
- **No mobile app.** The storefront is responsive (down to 375 px) instead.

---

## 2. Tech stack (fixed — do not swap without an ADR)

| Area              | Choice                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo          | pnpm 9 workspaces + Turborepo, Node.js 22 LTS, TypeScript `strict: true` everywhere                                                                            |
| API               | NestJS (`apps/api`), Prisma ORM, PostgreSQL 16 + **pgvector** (`vector` extension; Neon in production, `pgvector/pgvector:pg16` image locally and in tests)    |
| Validation        | Zod schemas in `packages/shared`, used by the API (Zod pipe) and the web app (react-hook-form)                                                                  |
| AI                | Google Gemini behind interfaces: `LlmProvider` (chat + **function calling**) and `EmbeddingProvider` (`gemini-embedding-001`, 768 dims). Deterministic `FakeAiProvider` (scripted tool calls) and `FakeEmbeddingProvider` (hashed bag-of-words vectors, so related words land close) for every test |
| Web (store+admin) | Next.js 16 App Router (`apps/web`), Tailwind CSS v4, shadcn/ui, next-intl (ar/en + RTL), TanStack Query. Store under `app/[locale]/(store)`, admin under `app/[locale]/admin` |
| Images            | Product images in **Vercel Blob** (free tier); seed images from `docs/design/photos`                                                                            |
| Unit tests        | Jest (API), Vitest + RTL + MSW (web)                                                                                                                           |
| Integration tests | Jest + Supertest + Testcontainers (`pgvector/pgvector:pg16`)                                                                                                   |
| E2E tests         | Playwright (`apps/e2e`) — storefront and admin journeys, en + ar, axe; AI = fake provider                                                                       |
| CI/CD             | GitHub Actions; API + web → Vercel; DB → Neon                                                                                                                   |

## 3. Repository layout

```
apps/
  api/        NestJS API          (src/<module>/{*.controller,*.service,*.repository,*.module,dto}.ts)
  web/        Next.js storefront + admin dashboard
  e2e/        Playwright tests (store + admin journeys)
packages/
  shared/     Zod schemas, shared types, constants (no runtime deps on Nest/React)
  config/     Shared ESLint, Prettier, tsconfig presets
docs/
  ENGINEERING.md, ARCHITECTURE.md, design/*.png, adr/*.md
```

- **API module pattern:** `controller` (HTTP only) → `service` (business logic) → `repository` (the only layer that touches Prisma / raw SQL) → `dto` (Zod schemas from `packages/shared`).
- Main API modules: `auth`, `users`, `catalog` (categories, products, public listing), `search` (embeddings, hybrid search), `cart`, `orders`, `checkout` (payment provider), `assistant` (chat, tools, pending actions, audit), `admin` (stats), `media` (image upload), `cron`, `health`.

---

## 4. Git workflow

1. **One Linear issue = one branch = one PR.** Branch name = Linear's suggested branch name.
2. `main` is protected: no direct pushes, PR required, **all CI checks must pass**, branch up to date, squash merge. Nobody merges with `--admin`, nobody force-pushes `main`.
3. **Commits:** Conventional Commits, enforced by commitlint + Husky. Scopes: `api`, `web`, `db`, `ai`, `search`, `assistant`, `auth`, `cart`, `orders`, `admin`, `ci`, `deploy`, `docs`, `repo`, `ops` (daily cron, demo reset, security hardening).
4. **PR title** = Conventional Commit + Linear ID: `feat(search): hybrid semantic search endpoint [DUK-14]`.
5. Aim for < 600 changed lines (excluding lockfiles and generated files). Split if bigger.

## 5. Pull request description (`.github/pull_request_template.md`)

```md
## Summary

What this PR does and why, in 2–4 sentences. Closes DUK-XX.

## Changes

- Backend: …
- Web (store / admin): …
- Database / migrations: …
- Infra / CI: …

## Screenshots (required for any UI change)

| Prototype | Implementation (EN) | Implementation (AR / RTL) |
| --------- | ------------------- | ------------------------- |

## How to test

1. `pnpm i && pnpm db:up && pnpm dev`
2. Steps a reviewer can follow, with expected results.

## Tests added

- Unit: …
- Integration: …
- E2E (Playwright): …
- Coverage: api __% · web __%

## Security considerations

Auth/roles, ownership scoping, input validation, assistant safety, secrets, rate limits touched by this PR — or "None".

## Checklist

- [ ] Every item in the issue's Definition of Done is met
- [ ] CI is green (lint, typecheck, unit, integration, e2e, build, security)
- [ ] No `console.log`, commented-out code, `any` without reason, or TODO without a Linear issue
- [ ] Both languages (ar/en) and RTL checked for UI changes, desktop + 375 px
- [ ] Docs / README / .env.example updated if behaviour or config changed
```

## 6. Code comments

- Comment **why**, not what. Every exported service method, guard, hook and non-obvious function gets a short TSDoc comment.
- Security- and integrity-relevant decisions (role checks, cart/order ownership, token handling, stock decrement, price snapshots, assistant confirmation, prompt-injection defenses) **must** have a comment naming the threat or failure they prevent.
- No commented-out code. A TODO must reference a Linear issue: `// TODO(DUK-31): …`.

---

## 7. Testing policy (non-negotiable)

**Every file with logic has a test file next to it** (`foo.service.ts` → `foo.service.spec.ts`; `ProductCard.tsx` → `ProductCard.test.tsx`).

| What                              | Minimum tests                                                                                                                                                                                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Controllers**                   | Unit: right service call with validated input; error → HTTP code mapping. Integration (Supertest): happy path + 400 + 401 + 403 (wrong role) + 404 (another shopper's cart/order) for every endpoint.                                                                                         |
| **Services**                      | Unit with mocked repositories/providers: every branch, every thrown error.                                                                                                                                                                                                                     |
| **Repositories**                  | Integration against real Postgres + pgvector (Testcontainers): queries, ownership scoping always applied, ordering, constraint violations mapped to domain errors.                                                                                                                            |
| **Guards / pipes / interceptors** | Unit: allow + deny (missing/expired token, wrong role, malformed input).                                                                                                                                                                                                                       |
| **Search**                        | Unit: query normalisation (Arabic: alef/yaa/taa-marbuta folding, diacritics, prefixes), rank fusion, filters. Integration with `FakeEmbeddingProvider`: Arabic and English queries return the expected products, filters (category, price) apply, empty query lists all, inactive products never appear. |
| **Orders integrity**              | Integration: **two parallel checkouts for the last unit → exactly one 201, one 409 `OUT_OF_STOCK`**; `Idempotency-Key` replay returns the same order; prices are snapshotted (changing a product price later does not change old orders); status machine NEW → SHIPPED → DELIVERED only. |
| **AI assistant**                  | Unit with `FakeAiProvider`: tool selection, argument validation, max-steps cutoff, recommendations come only from real catalog ids, pending action created but **cart unchanged until confirm**, reply language follows the user, prompt-injection text in user input or product descriptions is treated as data. Never call the real AI API in tests. |
| **React components**              | Vitest + RTL: renders in **en and ar** (assert `dir="rtl"`), interactions, loading/empty/error states, validation messages. API mocked with MSW.                                                                                                                                              |
| **E2E**                           | Each user-facing issue adds or extends a Playwright journey (`apps/e2e`, both languages, `@axe-core/playwright`, desktop + 375 px where layout changes).                                                                                                                                      |

- **Coverage gates (CI fails below):** `apps/api` ≥ 85 % lines / 80 % branches; `apps/web` ≥ 80 % lines on `src/**`.
- Deterministic tests only: no real network, no real AI or embeddings, no real Google sign-in, no real Blob uploads, no sleeps (fake timers / Playwright auto-waiting), seeded data via factories, fixed clock injected where time matters.
- A bug-fix PR starts with a failing test that reproduces the bug.

## 8. CI pipeline (GitHub Actions — all required for merge)

Runs on every PR and on `main`:

1. `setup` — pnpm store cache + Turborepo cache.
2. `lint` — ESLint (+ `eslint-plugin-security`, `jsx-a11y`) + Prettier check + i18n key parity (`messages/en.json` ↔ `messages/ar.json`) + `check:no-real-ai`.
3. `typecheck` — `tsc --noEmit` in every TS workspace.
4. `unit` — Jest + Vitest with coverage thresholds; coverage uploaded as an artifact.
5. `integration` — API integration tests against Testcontainers Postgres + pgvector.
6. `e2e` — build API + web, migrate + seed a CI Postgres (pgvector) service, Playwright (Chromium, en + ar). HTML report + traces uploaded on failure.
7. `build` — production build of API and web.
8. `security` — `pnpm audit --audit-level=high`, gitleaks; `codeql` workflow (JS/TS).
9. `pr-title` — Conventional Commit + `[DUK-n]` check.

Dependabot: npm and GitHub Actions, weekly; majors grouped and reviewed by hand.

## 9. CD (deploy on merge to `main`)

- Two Vercel projects: `dukkan-api` (one serverless function, bundled as in Mawid ADR 0002, region `fra1` next to Neon) and `dukkan-web`. Git deploys of `main` are disabled; PRs get Preview URLs.
- **Production** comes only from `.github/workflows/deploy.yml` after CI succeeds on `main`: `prisma migrate deploy` against Neon (direct URL) → deploy API → web → poll `GET /health` until it reports the merge SHA (fail after 10 min).
- **Cron:** Vercel Hobby allows one run per day → a daily housekeeping endpoint (`/internal/cron/daily`, `Authorization: Bearer $CRON_SECRET`) expires stale pending assistant actions, deletes guest carts older than 30 days and re-embeds products whose embedding failed.
- **Demo data:** a `reset-demo` workflow (manual + weekly) restores the seeded catalog, demo admin and demo shopper, like Mawid.
- **Secrets** live only in GitHub Actions secrets / Vercel env — never in the repo. `.env.example` documents every variable; `docs/deploy.md` lists where each is set. Mahmoud sets every secret himself; never ask him to paste one in chat.

---

## 10. Security baseline (applies to every issue)

- **Auth:** passwords hashed with **argon2id**. Access token = JWT, 15 min. Refresh token = opaque, 30 days, stored **hashed**, rotated on every use, reuse detection revokes the family, revoked on logout. Tokens live in `httpOnly`, `Secure`, `SameSite=Lax` cookies + `Origin` check on state-changing routes. No tokens in `localStorage`.
- **Google sign-in:** the client sends a Google **ID token**; the API verifies signature, `iss`, `aud`, `exp` and `email_verified` with `google-auth-library`, then creates or links the account by verified email via an `AuthIdentity(provider, subject)` row. The API never trusts an email or name sent by the client.
- **Roles:** `CUSTOMER`, `ADMIN`, enforced by a `RolesGuard` on every route. New sign-ups are always `CUSTOMER`; admins come only from the seed / `ADMIN_EMAILS` env. Role comes from the authenticated user — never from the request body.
- **Guest cart:** a random 128-bit `cartId` in an `httpOnly` cookie identifies a guest cart; on sign-in the guest cart is merged into the user's cart (quantities added, capped by stock) and the cookie is cleared. A cart or order of someone else returns **404**. Covered by integration tests.
- **Prices and stock:** the client never sends prices. Totals are computed on the server from current prices; the order stores a **price snapshot** per line. Stock is decremented inside the order transaction with a conditional update (`stock >= qty`) so overselling is impossible under races → `409 OUT_OF_STOCK`. `POST /orders` requires an `Idempotency-Key` header.
- **Payment:** behind a `PaymentProvider` interface. **Test mode only — no real money ever.** Which provider (fake test card vs Stripe test mode) is decided with Mahmoud in the payment issue before it starts (ADR).
- **AI assistant safety:**
  - Tools are a fixed allow-list (`search_products`, `get_product`, `view_cart`, `propose_add_to_cart`), each with a Zod schema; invalid arguments are rejected, not "fixed".
  - Tools run **as the current shopper** (user or guest cart): they only see public catalog data and that shopper's own cart.
  - `propose_add_to_cart` only creates a `PendingAssistantAction` (expires in 10 min). The cart changes only through `POST /assistant/actions/:id/confirm`, called by the shopper's tap — the model can never confirm. Product ids in a proposal must exist and be active.
  - Max 6 tool calls per turn; max 1 000 input chars; output length capped; rate limit 20 messages/min per user or guest cart + IP.
  - Product names and descriptions are passed to the model inside delimited blocks and treated as data (prompt-injection defense).
  - Every tool call (name, validated args, result summary, latency) is stored in `AssistantToolCall` for the admin audit view. No PII beyond what the shopper typed.
- **Uploads:** admin-only; images only (`image/jpeg|png|webp`, ≤ 2 MB, magic-byte check); random file names; served from Blob, never from the API.
- **Validation:** every body, query and param validated with Zod; unknown keys stripped.
- **HTTP hardening:** Helmet, strict CORS allow-list (web origin), `@nestjs/throttler` (auth: 5/min/IP; assistant: 20/min; search: 60/min/IP; orders: 10/min/user).
- **Data & logs:** no PII in logs (emails and phones masked); structured logs with request id; errors return a generic message + request id, never stack traces.
- **Secrets:** gitleaks in CI; `.env*` git-ignored.

## 11. UI rules

- Match the prototype (`docs/design/`): layout, spacing, hierarchy, copy, photos. Deviations need a note + screenshot in the PR.
- Every string from next-intl (`messages/en.json`, `messages/ar.json`); logical CSS (`ms-*`, `me-*`, `start`, `end`) only; shadcn/ui themed to the prototype; Playwright runs axe on every page.
- **Look (bold & colorful):** indigo `#24125F` (header, dark panels), red-orange `#D4380F` (primary buttons, prices — white text on it passes AA), yellow `#FFC83D` (promo strip, badges, cart button), mint `#19C2A0`, lilac `#EEE8FF` (soft panels). Category tints: electronics `#BFEFE3`, sports `#FFE08A`, fashion `#FFCDBE`, home `#DCD2FF`. Fonts: **Cairo** (headings, 800–900) + **IBM Plex Sans Arabic** (body), both for Latin and Arabic. Large radii (14–28 px). WCAG AA contrast.
- Prices: `1,299 ج.م` (ar) / `EGP 1,299` (en); Western digits in both languages.
- Every data view has loading (skeleton), empty and error (with retry) states.
- Responsive down to 375 px; the assistant drawer becomes full-screen on phones.
- Use `next/image` for product photos with explicit sizes.

## 12. Global Definition of Done (in addition to each issue's own DoD)

- [ ] Acceptance criteria met and demonstrated in the PR.
- [ ] Tests per §7 written and passing; coverage gates pass.
- [ ] CI fully green; PR description complete per §5.
- [ ] UI matches the prototype in **en** and **ar/RTL**, desktop + 375 px.
- [ ] Security baseline §10 respected; ownership and roles tested for every new endpoint.
- [ ] No new lint warnings, no `any`, no `console.log`.
- [ ] Docs / `.env.example` / README updated where relevant.
- [ ] Merged to `main` and **deployed**; the feature works on the live URLs.
