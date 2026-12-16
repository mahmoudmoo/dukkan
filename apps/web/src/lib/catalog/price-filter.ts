/**
 * The category page's price pills (prototype: Any / Under 1,000 / Under 2,000). "Under 1,000"
 * means below 1,000, and the API's `maxPrice` is inclusive, so the cap is 999.
 */
export const PRICE_FILTERS = ['any', 'u1000', 'u2000'] as const;
export type PriceFilter = (typeof PRICE_FILTERS)[number];

const MAX_PRICE: ReadonlyMap<PriceFilter, number> = new Map([
  ['u1000', 999],
  ['u2000', 1999],
]);

/** Reads `?price=` (first value only); anything unknown means "any price". */
export function readPriceFilter(raw: string | string[] | undefined): PriceFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return PRICE_FILTERS.find((filter) => filter === value) ?? 'any';
}

export function maxPriceOf(filter: PriceFilter): number | undefined {
  return MAX_PRICE.get(filter);
}
