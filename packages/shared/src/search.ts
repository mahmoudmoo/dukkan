import { z } from 'zod';

import {
  PRICE_MAX_EGP,
  PRICE_MIN_EGP,
  ProductSummarySchema,
  queryInt,
  SlugSchema,
} from './catalog';

/** `GET /search` result count: default and hard cap. */
export const SEARCH_LIMIT_DEFAULT = 12;
export const SEARCH_LIMIT_MAX = 24;
/** Longest accepted query, in characters after trimming (bounds the work one request can ask for). */
export const SEARCH_QUERY_MAX_LENGTH = 200;

/**
 * Query of `GET /search`. `q` is what the shopper typed, in Arabic or English; a blank or too
 * long `q` is a 400, never an empty result.
 */
export const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_LENGTH),
  category: SlugSchema.optional(),
  maxPrice: queryInt(PRICE_MIN_EGP, PRICE_MAX_EGP).optional(),
  limit: queryInt(1, SEARCH_LIMIT_MAX).default(SEARCH_LIMIT_DEFAULT),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** Which half of hybrid search found a product: its meaning, its words, or both. */
export const MatchedBySchema = z.enum(['meaning', 'words', 'both']);
export type MatchedBy = z.infer<typeof MatchedBySchema>;

export const SearchResultSchema = z.object({
  product: ProductSummarySchema,
  /**
   * How close the product's meaning is to the query, 0–100 (cosine similarity × 100). `null`
   * when only the words matched, so the storefront shows no "92% match" badge.
   */
  matchPercent: z.number().int().min(0).max(100).nullable(),
  matchedBy: MatchedBySchema,
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

/** `GET /search`. */
export const SearchResponseSchema = z.object({
  /** The query as the shopper typed it (trimmed). */
  query: z.string(),
  results: z.array(SearchResultSchema),
  /** Server time spent on the search, in whole milliseconds. */
  tookMs: z.number().int().nonnegative(),
  /**
   * `true` when the meaning half was unavailable (the embedding call failed or took over 2 s),
   * so the results come from the words alone.
   */
  degraded: z.boolean(),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** `GET /products/:slug/similar` result count: default and hard cap. */
export const SIMILAR_LIMIT_DEFAULT = 4;
export const SIMILAR_LIMIT_MAX = 8;

/** Query of `GET /products/:slug/similar`. */
export const SimilarProductsQuerySchema = z.object({
  limit: queryInt(1, SIMILAR_LIMIT_MAX).default(SIMILAR_LIMIT_DEFAULT),
});
export type SimilarProductsQuery = z.infer<typeof SimilarProductsQuerySchema>;

/**
 * How the similar products were chosen: by the stored vectors (`meaning`), or, while the product
 * has no indexed vector yet, the newest products of its category (`category`).
 */
export const SimilarBasisSchema = z.enum(['meaning', 'category']);
export type SimilarBasis = z.infer<typeof SimilarBasisSchema>;

/** `GET /products/:slug/similar`: other active products, closest first; never the product itself. */
export const SimilarProductsResponseSchema = z.object({
  items: z.array(ProductSummarySchema),
  basis: SimilarBasisSchema,
});
export type SimilarProductsResponse = z.infer<typeof SimilarProductsResponseSchema>;
