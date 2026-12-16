import { describe, expect, it } from 'vitest';

import { safeNextPath, signInHref } from './next-path';

describe('safeNextPath', () => {
  it.each([
    ['/admin', '/admin'],
    ['/admin/orders?status=new#top', '/admin/orders?status=new#top'],
    ['/en/admin', '/admin'],
    ['/ar', '/'],
    ['/ar?x=1', '/?x=1'],
    ['/english-books', '/english-books'],
  ])('keeps the same-site path %s as %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    [null],
    [undefined],
    [''],
    ['admin'],
    ['https://evil.example/'],
    ['//evil.example'],
    ['/\\evil.example'],
    ['/en//evil.example'],
    ['/admin\nSet-Cookie'],
    [`/${'a'.repeat(600)}`],
    ['/sign-in'],
    ['/en/sign-up?next=%2Fadmin'],
  ])('falls back to the home page for %s', (input) => {
    expect(safeNextPath(input)).toBe('/');
  });
});

describe('signInHref', () => {
  it('remembers where to go back to', () => {
    expect(signInHref('/admin/products')).toBe('/sign-in?next=%2Fadmin%2Fproducts');
  });

  it('adds no next for the home page or a refused target', () => {
    expect(signInHref('/')).toBe('/sign-in');
    expect(signInHref('//evil.example')).toBe('/sign-in');
  });
});
