import { describe, expect, it } from 'vitest';

import {
  SEARCH_LIMIT_DEFAULT,
  SEARCH_LIMIT_MAX,
  SEARCH_QUERY_MAX_LENGTH,
  SearchQuerySchema,
  SearchResponseSchema,
} from './search';

describe('SearchQuerySchema', () => {
  it('trims q and applies the default limit', () => {
    expect(SearchQuerySchema.parse({ q: '  حاجة للجيم ' })).toEqual({
      q: 'حاجة للجيم',
      limit: SEARCH_LIMIT_DEFAULT,
    });
  });

  it('coerces the numeric filters from the query string', () => {
    expect(
      SearchQuerySchema.parse({ q: 'gift', category: 'home', maxPrice: '1000', limit: '5' }),
    ).toEqual({ q: 'gift', category: 'home', maxPrice: 1000, limit: 5 });
  });

  it.each([
    ['an empty q', { q: '' }],
    ['a blank q', { q: '   \t ' }],
    ['a missing q', {}],
    ['a q over the limit', { q: 'a'.repeat(SEARCH_QUERY_MAX_LENGTH + 1) }],
    ['a limit over the cap', { q: 'mat', limit: String(SEARCH_LIMIT_MAX + 1) }],
    ['a zero limit', { q: 'mat', limit: '0' }],
    ['a zero maxPrice', { q: 'mat', maxPrice: '0' }],
    ['a fractional maxPrice', { q: 'mat', maxPrice: '9.5' }],
    ['a category with capitals', { q: 'mat', category: 'Home' }],
    ['a category with a leading hyphen', { q: 'mat', category: '-home' }],
  ])('rejects %s', (_label, input) => {
    expect(SearchQuerySchema.safeParse(input).success).toBe(false);
  });

  it('accepts a q of exactly the maximum length', () => {
    expect(SearchQuerySchema.safeParse({ q: 'a'.repeat(SEARCH_QUERY_MAX_LENGTH) }).success).toBe(
      true,
    );
  });
});

describe('SearchResponseSchema', () => {
  const product = {
    id: 'p1',
    slug: 'yoga-mat',
    nameAr: 'مات يوجا',
    nameEn: 'Yoga Mat',
    categoryKey: 'sports',
    priceEgp: 450,
    compareAtPriceEgp: null,
    discountPercent: null,
    imageUrl: '/products/p5.jpg',
    stockState: 'in_stock',
    stockLeft: null,
  };

  it('accepts a keyword-only hit without a percent', () => {
    const response = {
      query: 'mat',
      results: [{ product, matchPercent: null, matchedBy: 'words' }],
      tookMs: 12,
      degraded: true,
    };
    expect(SearchResponseSchema.parse(response)).toEqual(response);
  });

  it('rejects a percent above 100', () => {
    expect(
      SearchResponseSchema.safeParse({
        query: 'mat',
        results: [{ product, matchPercent: 101, matchedBy: 'meaning' }],
        tookMs: 1,
        degraded: false,
      }).success,
    ).toBe(false);
  });
});
