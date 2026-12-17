# Dukkan · دكّان

A bilingual (Arabic RTL + English) online store with **semantic search** and an **AI shopping assistant**.

- Search understands meaning, not just words: products are embedded with Gemini and searched with Postgres **pgvector**, so "حاجة للجيم" or "gift for a coffee lover" finds the right products.
- The assistant recommends real products from the catalog and **only adds to your cart after you confirm**.
- Admins manage products (re-embedded on save) and orders.

![Dukkan storefront home (Arabic)](docs/design/s-home-ar.png)

> 🚧 Work in progress, built issue by issue. Approved prototype: https://claude.ai/artifact/EZgHGMjv2Dt7kYGxWeY11G · designs in [docs/design](docs/design).

## Stack

| Area       | Choice                                                                             |
| ---------- | ---------------------------------------------------------------------------------- |
| Monorepo   | pnpm 9 workspaces + Turborepo, Node.js 22, TypeScript strict                       |
| API        | NestJS, Prisma, PostgreSQL 16 + pgvector (Neon)                                    |
| Web        | Next.js 16 App Router, Tailwind CSS v4, shadcn/ui, next-intl (ar/en + RTL)         |
| AI         | Google Gemini (chat with function calling + embeddings) behind provider interfaces |
| Validation | Zod schemas shared by API and web (`packages/shared`)                              |
| Tests      | Jest, Vitest + RTL + MSW, Testcontainers, Playwright                               |
| CI/CD      | GitHub Actions → Vercel                                                            |

Dukkan reuses the foundations of its sister project [Mawid](https://github.com/mahmoudmoo/mawid); see [ADR 0001](docs/adr/0001-monorepo-and-stack.md).

## Quick start

Requires Node.js 22, pnpm 9 (`corepack enable`) and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up          # Postgres 16 + pgvector on :5432
pnpm db:migrate     # apply the committed migrations
pnpm db:seed        # demo catalog, demo accounts and two past orders (safe to re-run)
pnpm --filter @dukkan/api embed:backfill   # search vectors for the catalog (fake embeddings locally)
pnpm dev            # API on http://localhost:4000, web on http://localhost:3000
```

- API: `GET http://localhost:4000/health`, docs at `/docs` outside production.
- Web: http://localhost:3000/ar (RTL) and http://localhost:3000/en.
- Demo accounts: `admin@dukkan.test` and `shopper@dukkan.test`, with the passwords set in
  `SEED_ADMIN_PASSWORD` and `SEED_SHOPPER_PASSWORD` (see `.env.example`).
- `pnpm db:studio` opens Prisma Studio on the local database.
- Search vectors come from the deterministic fake locally. To try real Gemini embeddings, put your own
  `GEMINI_API_KEY` in `.env` and run `pnpm --filter @dukkan/api ai:smoke-embed` (one real call, never
  run in CI).
- Search: `GET http://localhost:4000/search?q=حاجة للجيم`. To measure search quality, run
  `pnpm --filter @dukkan/api search:eval` (uses the provider in `.env`; with a real `GEMINI_API_KEY`
  it makes one call per query) or point it at a deployed API with `--url https://<api-host>`. The
  queries and expected products live in `apps/api/test/search-eval/cases.json`.

## Scripts

| Command                 | What it does                                          |
| ----------------------- | ----------------------------------------------------- |
| `pnpm lint`             | ESLint, Prettier, the no-real-AI guard and i18n check |
| `pnpm typecheck`        | `tsc --noEmit` in every package                       |
| `pnpm test`             | Unit tests with coverage gates                        |
| `pnpm test:integration` | API tests against a real Postgres (Testcontainers)    |
| `pnpm test:e2e`         | Playwright journeys (needs `pnpm db:test:up`)         |
| `pnpm build`            | Builds shared, API and web                            |
| `pnpm i18n:check`       | Verifies `en.json` and `ar.json` have the same keys   |

## Docs

- [Engineering Standards](docs/ENGINEERING.md) — the rules every change follows
- [Architecture](docs/ARCHITECTURE.md) · [ADRs](docs/adr)
- [Testing](docs/testing.md) · [CI and branch protection](docs/ci.md) · [Deployment](docs/deploy.md)
- [CLAUDE.md](CLAUDE.md) — how AI agents (and humans) work in this repo

## License

See [LICENSE](LICENSE).
