# Dukkan — Architecture

> Skeleton. Each issue that adds a module fills in its section; [ENGINEERING.md](ENGINEERING.md)
> stays the source of truth for rules, this file explains how the parts fit together.

## Overview

```
Browser ──► apps/web (Next.js 16, Vercel)
              │  same-origin /api/* rewrite
              ▼
            apps/api (NestJS, Vercel) ──► Postgres 16 + pgvector (Neon)
                                     └──► Gemini (chat + embeddings, behind provider interfaces)
```

- **apps/web** renders the storefront (`app/[locale]/(store)`) and the admin dashboard
  (`app/[locale]/admin`) in Arabic (RTL, default) and English. It calls the API through its own
  origin (`/api/*`, rewritten by `next.config.ts`) so session cookies stay first-party.
- **apps/api** is a NestJS app. Every module follows controller → service → repository → dto;
  only repositories touch Prisma or raw SQL.
- **packages/shared** holds the Zod schemas and types both apps use, so a request is validated by
  the same schema on both sides.

## Request lifecycle (API)

1. `RequestIdMiddleware` assigns `x-request-id` (or keeps a safe incoming one).
2. pino-http logs the request with secrets and personal data redacted (`common/logging/redact.ts`).
3. The global `ZodValidationPipe` validates DTOs built with `createZodDto()`.
4. `AllExceptionsFilter` turns every error into `{ error: { code, message, requestId } }`.

## Health

- `GET /health` — liveness, returns the deployed commit SHA (`APP_VERSION`, else
  `VERCEL_GIT_COMMIT_SHA`).
- `GET /health/ready` — readiness, runs `SELECT 1` against Postgres.

## Data model

_Added in DUK-3 (schema + pgvector)._

## Search

_Added in DUK-13/DUK-14 (embeddings, hybrid search)._

## Assistant

_Added with the assistant issues (tools, pending actions that the shopper confirms, audit log)._

## Auth

_Added in DUK-6._
