-- DUK-21: counts storefront searches for the admin overview. No query text and no user id: only
-- a SHA-256 of the normalized query and the number of results.
CREATE TABLE "SearchLog" (
    "id" TEXT NOT NULL,
    "queryHash" TEXT NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SearchLog_createdAt_idx" ON "SearchLog"("createdAt");

-- The overview counts today's orders and assistant messages and lists the newest orders.
CREATE INDEX "Order_createdAt_idx" ON "Order"("createdAt");
CREATE INDEX "AssistantMessage_createdAt_idx" ON "AssistantMessage"("createdAt");
