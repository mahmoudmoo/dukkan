import { Inject, Injectable } from '@nestjs/common';

import {
  activeProductConditions,
  PRODUCT_SUMMARY_COLUMNS,
  type ProductSummaryRecord,
} from '../catalog/catalog.repository';
import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';

/** The product whose neighbours are asked for. */
export interface SimilarSource {
  id: string;
  categoryKey: string;
  /** It has a vector that describes its current text (`INDEXED`). */
  indexed: boolean;
}

/**
 * Reads for "similar products". Only stored vectors are compared: no embedding model is called
 * here, so the row costs one SQL query and never an AI request.
 */
@Injectable()
export class SimilarProductsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  /** The active product with this slug, or `null` for an unknown or inactive one alike. */
  async findSource(slug: string): Promise<SimilarSource | null> {
    const [row] = await this.prisma.$queryRaw<SimilarSource[]>`
      SELECT p."id", c."key" AS "categoryKey",
             (p."embeddingStatus" = 'INDEXED' AND p."embedding" IS NOT NULL) AS "indexed"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE p."slug" = ${slug} AND p."active" = true`;
    return row ?? null;
  }

  /**
   * Active, `INDEXED` products closest to the source's stored vector by cosine distance (the
   * HNSW index), the source itself excluded. Ties go to the id, so the order is stable.
   */
  nearestNeighbours(sourceId: string, limit: number): Promise<ProductSummaryRecord[]> {
    return this.prisma.$queryRaw<ProductSummaryRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions({})}
        AND p."embeddingStatus" = 'INDEXED'
        AND p."embedding" IS NOT NULL
        AND p."id" <> ${sourceId}
      ORDER BY p."embedding" <=> (SELECT s."embedding" FROM "Product" s WHERE s."id" = ${sourceId}),
               p."id" ASC
      LIMIT ${limit}`;
  }

  /** The newest active products of the category, the source itself excluded. */
  sameCategoryNewest(
    sourceId: string,
    categoryKey: string,
    limit: number,
  ): Promise<ProductSummaryRecord[]> {
    return this.prisma.$queryRaw<ProductSummaryRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions({ categoryKey })}
        AND p."id" <> ${sourceId}
      ORDER BY p."createdAt" DESC, p."id" ASC
      LIMIT ${limit}`;
  }
}
