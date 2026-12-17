# 0004. Payment: a fake test card behind a provider interface

- Status: Accepted
- Date: 2026-12-17

The issue (DUK-12) named this record `0002-payment.md`; that number was already taken by the Vercel
bundling ADR, so it is 0004.

## Context

Dukkan is a portfolio shop, so no real money ever moves. Checkout still has to behave like a real
one: it charges a card, a declined card must leave nothing behind, and a retried request must never
charge twice or sell the same last unit to two shoppers.

Two options were on the table:

- **A. A fake test card, built in.** No third-party account, no secret, no network call. Fixed test
  numbers approve or decline.
- **B. Stripe in test mode.** Realistic, but it needs an account, keys set as secrets and a webhook,
  and every CI run and preview would depend on a third party.

The owner chose **A** on 2026-12-17.

## Decision

- `PaymentProvider` is an interface (`charge(request) → succeeded | declined`), bound by the
  `PAYMENT_PROVIDER` token. `FakePaymentProvider` is the only binding. A Stripe provider can replace
  it later without touching the checkout flow.
- Test cards (`TEST_CARDS` in `@dukkan/shared`): `4242 4242 4242 4242` is approved and
  `4000 0000 0000 0002` is declined. Any other number is declined as `unknown_test_card`, and a
  card past its expiry month (UTC) is declined as `expired_card`.
- Only the card brand and last four digits are stored (`Order.cardBrand`, `Order.cardLast4`, with a
  CHECK of exactly four digits). The full number and the CVC are never stored, never logged (the
  logger redacts `cardNumber` and `cvc` at any depth) and never part of the idempotency hash.
- `POST /checkout` runs in one database transaction:
  1. a per-shopper advisory lock (`pg_advisory_xact_lock`, transaction-scoped so it works through
     Neon's pooled connection) serializes one shopper's checkouts;
  2. a known `Idempotency-Key` returns the same order (200), or 422 when the body differs;
  3. stock is taken with a conditional `UPDATE … WHERE stock >= quantity RETURNING …`, line by line
     in product-id order, which also snapshots name, price and photo under the row lock;
  4. the card is charged inside the transaction, so a decline rolls back the stock and leaves the
     cart as it was, and the same key can be retried with another card;
  5. the order is written and the cart emptied.
- Prices and totals come only from the database (shipping: free from 1500 EGP, else 50 EGP).
- Checkout is limited to 10 requests per minute per shopper.

## Consequences

- No secrets or accounts are needed, and tests stay offline and deterministic.
- Holding a transaction open during the charge is fine for an in-process fake. A real provider
  should move the charge out of the transaction (reserve, charge, then confirm or release) before it
  is swapped in.
- Cancelling an order puts its units back in stock but leaves `paymentStatus` as `PAID`: there is no
  refund in test mode. Refunds come with a real provider.
