# 0001. Monorepo and stack reused from Mawid

- Status: Accepted
- Date: 2026-12-16

## Context

Dukkan is a bilingual store with semantic search and an AI shopping assistant, to be built issue
by issue with the same quality bar as its sister project **Mawid** (a clinic booking app). Mawid's
web/API foundations (pnpm + Turborepo, NestJS + Prisma, Next.js + next-intl, Zod in a shared
package, Testcontainers, commit hooks, ESLint/Prettier/tsconfig presets) are already proven:
strict TypeScript, RTL-first UI, error envelope, request ids, redacted logs, coverage gates.

Rebuilding that tooling would cost days and drift from a setup that works. Copying it blindly
would drag in what only Mawid needs: the Flutter app, doctors, bookings, availability and the
`btree_gist` exclusion constraint.

## Decision

- Start from Mawid's foundations and keep only what is domain-free: root tooling,
  `packages/config`, `packages/shared` (errors + health), the API skeleton (config, logging,
  filters, Zod pipe, request id, health) and the web skeleton (next-intl, UI kit, language
  switcher, `[locale]` layout).
- **No mobile app.** The storefront is a responsive web app; dropping Flutter removes a whole
  toolchain and CI lane.
- **Postgres + pgvector** for semantic search instead of a separate vector database: products and
  their embeddings live in one database (Neon supports `vector`), so hybrid search is one SQL
  query and there is no second service to run, secure or keep in sync. Local and test databases
  use the `pgvector/pgvector:pg16` image.
- **Gemini behind interfaces** (`LlmProvider`, `EmbeddingProvider`) with deterministic fakes, so
  tests never call a real model (`scripts/check-no-real-ai.mjs` guards this).
- Dukkan's own look: Cairo + IBM Plex Sans Arabic, indigo / red-orange / yellow / mint / lilac.

## Consequences

- Later issues build on a working, tested base from the first commit.
- Fixes to shared tooling may need to be ported between the two repositories by hand.
- Changing any part of the stack in ENGINEERING.md §2 needs a new ADR.
