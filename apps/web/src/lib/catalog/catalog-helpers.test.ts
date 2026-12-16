import { describe, expect, it } from 'vitest';

import { categories } from '@/test/fixtures';

import { categoryLook } from './categories';
import { isDisplayableImage } from './image';
import { categoryNamesFor } from './names';
import { maxPriceOf, readPriceFilter } from './price-filter';
import { productListSearch } from './query';

describe('readPriceFilter and maxPriceOf', () => {
  it.each([
    [undefined, 'any', undefined],
    ['u1000', 'u1000', 999],
    [['u2000', 'u1000'], 'u2000', 1999],
    ['cheap', 'any', undefined],
  ] as const)('reads %j as %s (max %s)', (raw, filter, max) => {
    const read = readPriceFilter(raw as string | string[] | undefined);
    expect(read).toBe(filter);
    expect(maxPriceOf(read)).toBe(max);
  });
});

describe('productListSearch', () => {
  it('keeps only the filters that are set', () => {
    expect(productListSearch({})).toBe('');
    expect(
      productListSearch({
        category: 'sports',
        maxPrice: 999,
        sort: 'featured',
        page: 2,
        pageSize: 12,
      }),
    ).toBe('category=sports&maxPrice=999&sort=featured&page=2&pageSize=12');
  });
});

describe('categoryLook', () => {
  it('gives each prototype category its tint and photo', () => {
    expect(categoryLook('sports')).toEqual({ tint: '#ffe08a', image: '/seed/p4.jpg' });
  });

  it('falls back to lilac for a new category', () => {
    expect(categoryLook('toys').tint).toBe('#eee8ff');
    expect(categoryLook('__proto__').tint).toBe('#eee8ff');
  });
});

describe('categoryNamesFor', () => {
  it('maps keys to names in the page language', () => {
    expect(categoryNamesFor(categories, 'en').sports).toBe('Sports');
    expect(categoryNamesFor(categories, 'ar').sports).toBe('رياضة');
  });
});

describe('isDisplayableImage', () => {
  it.each([
    ['/seed/p1.jpg', true],
    ['https://abc.public.blob.vercel-storage.com/products/x.jpg', true],
    ['//evil.example/x.jpg', false],
    ['https://evil.example/x.jpg', false],
    ['http://abc.public.blob.vercel-storage.com/x.jpg', false],
    ['https://public.blob.vercel-storage.com.evil.example/x.jpg', false],
    ['not a url', false],
  ])('%s → %s', (url, expected) => {
    expect(isDisplayableImage(url)).toBe(expected);
  });
});
