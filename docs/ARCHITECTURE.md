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

One Postgres 16 database with the `vector` (pgvector) and `pg_trgm` extensions. The schema is
`apps/api/prisma/schema.prisma`; the first migration (`prisma/migrations/*_init`) also adds what
Prisma cannot express: the HNSW index, CHECK constraints and the order-number sequence.

```mermaid
erDiagram
  User ||--o{ AuthIdentity : "signs in with"
  User ||--o{ RefreshToken : "has sessions"
  User |o--o| Cart : "owns (signed in)"
  User ||--o{ Order : places
  User |o--o{ AssistantConversation : "chats in"
  Category ||--o{ Product : groups
  Cart ||--o{ CartItem : holds
  Product ||--o{ CartItem : "is in"
  Order ||--o{ OrderItem : contains
  Product ||--o{ OrderItem : "snapshot of"
  Cart ||--o{ PendingAssistantAction : "awaits confirmation"
  Product ||--o{ PendingAssistantAction : proposes
  AssistantConversation ||--o{ AssistantMessage : has
  AssistantConversation ||--o{ AssistantToolCall : logs
  AssistantConversation |o--o{ PendingAssistantAction : raises

  User {
    string email UK "lower-case (CHECK)"
    string passwordHash "argon2id, null for Google-only"
    enum role "CUSTOMER | ADMIN"
  }
  Product {
    string slug UK
    int priceEgp "> 0"
    int compareAtPriceEgp "> price when set"
    int stock ">= 0"
    vector embedding "768, HNSW cosine"
    enum embeddingStatus "PENDING | INDEXED | FAILED"
    string searchText "normalised ar+en, trigram GIN"
  }
  Cart {
    string id PK "random 128-bit token"
    string userId UK "null for guests"
  }
  CartItem {
    int quantity "> 0, unique per cart+product"
  }
  Order {
    string number UK "DK-1001, DK-1002, ..."
    enum status "NEW | SHIPPED | DELIVERED | CANCELLED"
    int totalEgp "= subtotal + shipping"
    string idempotencyKey "unique per user"
  }
  OrderItem {
    string nameAr "snapshot"
    string nameEn "snapshot"
    int priceEgp "snapshot"
    int quantity "> 0"
  }
  PendingAssistantAction {
    enum type "ADD_TO_CART"
    enum status "PENDING | CONFIRMED | REJECTED | EXPIRED"
    datetime expiresAt
  }
```

- **Money** is whole Egyptian pounds in `Int` columns (`*Egp`); there are no fractional prices.
- **Orders copy** each product's names and price into `OrderItem`, so later price edits never
  change a past order. Numbers come from the `order_number_seq` sequence, so they are unique and
  ordered without a lock.
- **Stock** never goes below zero: the CHECK makes an oversell fail even if two checkouts race.
- **Carts** are keyed by a random token kept in a cookie, so a guest has a cart before signing in.
- **The assistant** can only _propose_ a cart change (`PendingAssistantAction`); the shopper
  confirms it in the UI. Every tool call is logged in `AssistantToolCall`.
- **Search text**: `src/common/text/normalize.ts` folds Arabic spelling variants (أ/إ/آ → ا,
  ى → ي, ة → ه, diacritics and tatweel removed, Arabic-Indic digits → ASCII) so "مطحنه قهوه"
  finds "مطحنة قهوة". Queries are folded the same way.
- **Migrations**: Prisma cannot describe the HNSW index, so `prisma migrate dev` would try to drop
  it. Create new migrations with `--create-only` and delete that `DROP INDEX` line (see the note at
  the top of `schema.prisma`).

### Demo data

`pnpm db:seed` (`prisma/seed/`) adds the prototype's 4 categories and 13 products (photos in
`apps/web/public/seed/`, credits in `CREDITS.md` there), the demo admin and shopper (passwords from
`SEED_ADMIN_PASSWORD` / `SEED_SHOPPER_PASSWORD`, never defaulted in code) and two past orders. It is
idempotent: rows are found by natural key and only created when missing, so it never overwrites
admin edits. Embeddings stay `PENDING` until the indexer (DUK-14) fills them.

## Search

_Added in DUK-13/DUK-14 (embeddings, hybrid search)._

## Assistant

_Added with the assistant issues (tools, pending actions that the shopper confirms, audit log)._

## Auth

_Added in DUK-6._
