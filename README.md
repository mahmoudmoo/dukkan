# Dukkan · دكّان

A bilingual (Arabic RTL + English) online store with **semantic search** and an **AI shopping assistant**.

- Search understands meaning, not just words: products are embedded with Gemini and searched with Postgres **pgvector**, so "حاجة للجيم" or "gift for a coffee lover" finds the right products.
- The assistant recommends real products from the catalog and **only adds to your cart after you confirm**.
- Admins manage products (re-embedded on save) and orders.

Stack: pnpm + Turborepo · NestJS + Prisma + Postgres/pgvector (Neon) · Next.js 16 + next-intl + shadcn/ui · Gemini behind a provider interface · Playwright · GitHub Actions → Vercel.

> 🚧 Work in progress. Engineering rules: [docs/ENGINEERING.md](docs/ENGINEERING.md). Designs: [docs/design](docs/design).
