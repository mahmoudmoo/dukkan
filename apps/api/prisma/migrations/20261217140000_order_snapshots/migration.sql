-- DUK-12: checkout. Each order line keeps the product photo it was bought with, and the order
-- keeps the card brand and last 4 digits for the receipt (never the card number or CVC).

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "cardBrand" TEXT,
ADD COLUMN "cardLast4" TEXT;

-- AlterTable: added nullable, filled from the product for any existing line, then required.
ALTER TABLE "OrderItem" ADD COLUMN "imageUrl" TEXT;

UPDATE "OrderItem" AS oi
SET "imageUrl" = p."imageUrl"
FROM "Product" AS p
WHERE p."id" = oi."productId";

ALTER TABLE "OrderItem" ALTER COLUMN "imageUrl" SET NOT NULL;

-- ─── Hand-written: integrity rules ────────────────────────────────────────────────────────────

-- Only ever 4 digits: a longer value here would mean a card number leaked into the database.
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_cardLast4_check" CHECK ("cardLast4" IS NULL OR "cardLast4" ~ '^[0-9]{4}$');
