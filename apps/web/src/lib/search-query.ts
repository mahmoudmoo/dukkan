import type { PriceFilter } from '@/lib/catalog/price-filter';

/** Longest query sent to the search page; longer input is cut, not rejected. */
export const MAX_QUERY_LENGTH = 200;

/** Results asked of `GET /search`: the API's maximum, so one answer fills the page. */
export const SEARCH_RESULT_LIMIT = 24;

/** The query as typed (first `q` only, trimmed, capped), or '' for "all products". */
export function readQuery(q: string | string[] | undefined | null): string {
  const first = Array.isArray(q) ? q[0] : q;
  return (first ?? '').trim().slice(0, MAX_QUERY_LENGTH);
}

/** `?category=` (first value only) when it names a known category, else `undefined` (all). */
export function readCategory(
  raw: string | string[] | undefined,
  knownKeys: readonly string[],
): string | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value !== undefined && knownKeys.includes(value) ? value : undefined;
}

export interface SearchPageState {
  q: string;
  category: string | undefined;
  price: PriceFilter;
}

/**
 * The search page's URL parameters for this state, defaults left out, so a shared link reads
 * `/search?q=…&category=sports&price=u1000` and "all, any price" is just `/search?q=…`.
 */
export function searchPageQuery(state: SearchPageState): Record<string, string> {
  const query: Record<string, string> = {};
  if (state.q !== '') query.q = state.q;
  if (state.category !== undefined) query.category = state.category;
  if (state.price !== 'any') query.price = state.price;
  return query;
}

/** `GET /search` path (through the same-origin `/api` proxy) for a query and its filters. */
export function searchApiPath(params: {
  q: string;
  category: string | undefined;
  maxPrice: number | undefined;
}): string {
  const search = new URLSearchParams({ q: params.q });
  if (params.category !== undefined) search.set('category', params.category);
  if (params.maxPrice !== undefined) search.set('maxPrice', String(params.maxPrice));
  search.set('limit', String(SEARCH_RESULT_LIMIT));
  return `/search?${search.toString()}`;
}
