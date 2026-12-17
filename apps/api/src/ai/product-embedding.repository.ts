import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';

import type { ProductDocumentParts } from './product-document';

/** What the indexer reads about one product. */
export interface IndexableProduct extends ProductDocumentParts {
  id: string;
  /** Version of the product's content: a write only lands if it is still the same. */
  updatedAt: Date;
  embeddingTextHash: string | null;
  hasEmbedding: boolean;
}

/** pgvector's text input form: `[0.1,0.2,…]`. */
export function toVectorLiteral(vector: readonly number[]): string {
  return `[${vector.join(',')}]`;
}

/**
 * Reads and writes product embeddings. Every write is raw SQL because Prisma cannot write the
 * `vector(768)` column, and it never touches `updatedAt`: a write only lands when `updatedAt`
 * still equals the value the indexer read, so a vector made from text an admin has since
 * changed is dropped instead of overwriting the newer one (the newer edit has its own job).
 */
@Injectable()
export class ProductEmbeddingRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  async findForIndexing(id: string): Promise<IndexableProduct | null> {
    const rows = await this.prisma.$queryRaw<IndexableProduct[]>`
      SELECT p."id", p."nameAr", p."nameEn", p."descriptionAr", p."descriptionEn",
             c."nameAr" AS "categoryNameAr", c."nameEn" AS "categoryNameEn",
             p."updatedAt", p."embeddingTextHash", (p."embedding" IS NOT NULL) AS "hasEmbedding"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE p."id" = ${id}`;
    return rows[0] ?? null;
  }

  /** Stores a new vector and marks the product INDEXED. False when the product changed since. */
  async saveEmbedding(
    product: Pick<IndexableProduct, 'id' | 'updatedAt'>,
    vector: readonly number[],
    textHash: string,
    now: Date,
  ): Promise<boolean> {
    const updated = await this.prisma.$executeRaw`
      UPDATE "Product"
      SET "embedding" = ${toVectorLiteral(vector)}::vector, "embeddingStatus" = 'INDEXED',
          "embeddedAt" = ${now}, "embeddingTextHash" = ${textHash}
      WHERE "id" = ${product.id} AND "updatedAt" = ${product.updatedAt}`;
    return updated > 0;
  }

  /** The stored vector still matches the text: back to INDEXED without a new embedding. */
  async markUnchanged(product: Pick<IndexableProduct, 'id' | 'updatedAt'>): Promise<boolean> {
    const updated = await this.prisma.$executeRaw`
      UPDATE "Product" SET "embeddingStatus" = 'INDEXED'
      WHERE "id" = ${product.id} AND "updatedAt" = ${product.updatedAt}`;
    return updated > 0;
  }

  /** Embedding failed: FAILED, so the backfill and the admin reindex pick it up again. */
  async markFailed(product: Pick<IndexableProduct, 'id' | 'updatedAt'>): Promise<boolean> {
    const updated = await this.prisma.$executeRaw`
      UPDATE "Product" SET "embeddingStatus" = 'FAILED'
      WHERE "id" = ${product.id} AND "updatedAt" = ${product.updatedAt}`;
    return updated > 0;
  }

  /** Ids of products waiting for a vector (PENDING or FAILED), oldest edit first. */
  async listStaleIds(limit: number): Promise<string[]> {
    const rows = await this.prisma.product.findMany({
      where: { embeddingStatus: { in: ['PENDING', 'FAILED'] } },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
      take: limit,
    });
    return rows.map(({ id }) => id);
  }
}
