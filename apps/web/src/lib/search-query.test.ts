import { describe, expect, it } from 'vitest';

import {
  MAX_QUERY_LENGTH,
  readCategory,
  readQuery,
  searchApiPath,
  searchPageQuery,
} from './search-query';

describe('readQuery', () => {
  it('takes the first value, trimmed and capped', () => {
    expect(readQuery(['  gym gear ', 'ignored'])).toBe('gym gear');
    expect(readQuery('x'.repeat(MAX_QUERY_LENGTH + 5))).toHaveLength(MAX_QUERY_LENGTH);
    expect(readQuery(undefined)).toBe('');
    expect(readQuery(null)).toBe('');
  });
});

describe('readCategory', () => {
  const keys = ['sports', 'home'];

  it('keeps a known category and drops anything else', () => {
    expect(readCategory('sports', keys)).toBe('sports');
    expect(readCategory(['home', 'sports'], keys)).toBe('home');
    expect(readCategory('toys', keys)).toBeUndefined();
    expect(readCategory(undefined, keys)).toBeUndefined();
  });
});

describe('searchPageQuery', () => {
  it('leaves the defaults out of the URL', () => {
    expect(searchPageQuery({ q: '', category: undefined, price: 'any' })).toEqual({});
    expect(searchPageQuery({ q: 'حاجة للجيم', category: 'sports', price: 'u1000' })).toEqual({
      q: 'حاجة للجيم',
      category: 'sports',
      price: 'u1000',
    });
  });
});

describe('searchApiPath', () => {
  it('asks for a full page with only the filters that are set', () => {
    expect(searchApiPath({ q: 'gym gear', category: undefined, maxPrice: undefined })).toBe(
      '/search?q=gym+gear&limit=24',
    );
    expect(searchApiPath({ q: 'قهوة', category: 'home', maxPrice: 999 })).toBe(
      '/search?q=%D9%82%D9%87%D9%88%D8%A9&category=home&maxPrice=999&limit=24',
    );
  });
});
