# CLAUDE.md

Guidance for AI coding agents (and humans) working in this repository.

## Read first

**[docs/ENGINEERING.md](docs/ENGINEERING.md)** is the source of truth: stack, repo layout, Git workflow,
PR template, testing policy (§7), CI (§8), security baseline (§10), UI rules (§11) and the global
Definition of Done (§12). If anything here disagrees with it, ENGINEERING.md wins.

The approved UI is the prototype (https://claude.ai/artifact/EZgHGMjv2Dt7kYGxWeY11G); screenshots
live in `docs/design/` (`s-*` storefront, `a-*` admin), product photos in `docs/design/photos/`.
Dukkan reuses the foundations of its sister project Mawid (see [ADR 0001](docs/adr/0001-monorepo-and-stack.md)).

## Layout

- `apps/api` — NestJS API · `apps/web` — Next.js storefront + admin · `apps/e2e` — Playwright (from DUK-4)
- `packages/shared` — Zod schemas and types · `packages/config` — ESLint, Prettier, tsconfig presets

## API module pattern

Every feature module in `apps/api/src/<module>/` follows:

```
<module>.controller.ts   HTTP only — no business logic
<module>.service.ts      business logic
<module>.repository.ts   the only layer that touches Prisma / raw SQL
<module>.module.ts
dto/                     Zod schemas from packages/shared, wrapped with createZodDto()
```

- Request validation: `class FooDto extends createZodDto(FooSchema) {}` — the global `ZodValidationPipe` validates it.
- Errors: throw Nest `HttpException`s; `AllExceptionsFilter` returns `{ error: { code, message, requestId } }`.
- Scoping: `userId` always comes from the authenticated user, never from the request body or query.

## Web rules

- Every visible string comes from `apps/web/messages/{en,ar}.json` (keys must match: `pnpm i18n:check`).
- Logical CSS only (`ms/me`, `ps/pe`, `start/end`) — enforced by the `dukkan/logical-css` lint rule.
- Prices are formatted per locale: `1,299 ج.م` (ar) / `EGP 1,299` (en).

## Before every commit

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration
```

Commits follow Conventional Commits with a scope from Standards §4
(`api, web, db, ai, search, assistant, auth, cart, orders, admin, ci, deploy, docs, repo`, plus `deps`
for Dependabot) — the commit-msg hook rejects anything else. Never use `--no-verify`, never put real
secrets in code or `.env.example`, never call the real AI API in tests (`pnpm check:no-real-ai`).
