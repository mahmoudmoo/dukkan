-- DUK-14: product embeddings. Remembers which text the stored vector was made from, so saving a
-- product whose names, descriptions and category did not change skips the embedding call.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "embeddingTextHash" TEXT;
