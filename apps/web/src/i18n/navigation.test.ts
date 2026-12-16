import { describe, expect, it } from 'vitest';

import { getPathname } from './navigation';

describe('navigation', () => {
  it('prefixes pathnames with the locale', () => {
    expect(getPathname({ href: '/cart', locale: 'en' })).toBe('/en/cart');
    expect(getPathname({ href: '/cart', locale: 'ar' })).toBe('/ar/cart');
  });
});
