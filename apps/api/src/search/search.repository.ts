import { Inject, Injectable } from '@nestjs/common';

import { toVectorLiteral } from '../ai/product-embedding.repository';
import {
  type ActiveProductFilter,
  activeProductConditions,
  PRODUCT_SUMMARY_COLUMNS,
  type ProductSummaryRecord,
} from '../catalog/catalog.repository';
import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';

import type { QueryTerm } from './search-query';

/** A product card found by its meaning, with its cosine similarity to the query (−1 to 1). */
export interface VectorRow extends ProductSummaryRecord {
  similarity: number;
}

/** A product card found by its words, with how many query words it contains. */
export interface KeywordRow extends ProductSummaryRecord {
  hits: number;
}

/**
 * The two legs of hybrid search, as raw SQL (Prisma cannot read the `vector(768)` column). Both
 * apply the storefront filters in SQL with `activeProductConditions`, so an inactive product or
 * one outside the price or category can never reach the fusion step.
 */
@Injectable()
export class SearchRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  /**
   * Nearest products by cosine distance (the HNSW index), among active products that have a
   * vector. A product still PENDING or FAILED is skipped, even if it kept an older vector: its
   * text changed since, so the old vector may describe something else.
   */
  vectorLeg(
    vector: readonly number[],
    filter: ActiveProductFilter,
    limit: number,
  ): Promise<VectorRow[]> {
    const literal = toVectorLiteral(vector);
    return this.prisma.$queryRaw<VectorRow[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS},
             (1 - (p."embedding" <=> ${literal}::vector))::float8 AS "similarity"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions(filter)}
        AND p."embeddingStatus" = 'INDEXED'
        AND p."embedding" IS NOT NULL
      ORDER BY p."embedding" <=> ${literal}::vector, p."id" ASC
      LIMIT ${limit}`;
  }

  /**
   * Products whose folded text (`searchText`: names, descriptions, tags) contains the most query
   * words. A word counts once, whichever of its spellings matched: as a substring (so "جيم"
   * finds "للجيم") or a close trigram match (a typo like "hoddie"). Ties go to the closer
   * spelling, then the id.
   *
   * The spellings come from `prepareQuery`, which keeps only letters and digits, and are bound
   * parameters: no query text is ever part of the SQL.
   */
  async keywordLeg(
    terms: readonly QueryTerm[],
    filter: ActiveProductFilter,
    limit: number,
  ): Promise<KeywordRow[]> {
    if (terms.length === 0) {
      return [];
    }
    const termIndexes: number[] = [];
    const variants: string[] = [];
    terms.forEach((term, index) => {
      for (const variant of term.variants) {
        termIndexes.push(index);
        variants.push(variant);
      }
    });
    return this.prisma.$queryRaw<KeywordRow[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS},
             count(DISTINCT t."term")::int AS "hits",
             max(word_similarity(t."variant", p."searchText"))::float8 AS "closeness"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      JOIN unnest(${termIndexes}::int[], ${variants}::text[]) AS t("term", "variant")
        ON strpos(p."searchText", t."variant") > 0 OR t."variant" <% p."searchText"
      WHERE ${activeProductConditions(filter)}
      GROUP BY p."id", c."key"
      ORDER BY "hits" DESC, "closeness" DESC, p."id" ASC
      LIMIT ${limit}`;
  }
}
