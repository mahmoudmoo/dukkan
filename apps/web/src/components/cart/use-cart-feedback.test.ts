import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { cartErrorKey } from './use-cart-feedback';

describe('cartErrorKey', () => {
  it.each([
    ['OUT_OF_STOCK', 'outOfStock'],
    ['PRODUCT_NOT_FOUND', 'notFound'],
    ['CART_FULL', 'full'],
    ['INTERNAL', 'generic'],
  ])('maps %s to the %s message', (code, key) => {
    expect(cartErrorKey(new ApiRequestError(409, code))).toBe(key);
  });

  it('says "try again" for a network failure', () => {
    expect(cartErrorKey(new TypeError('Failed to fetch'))).toBe('generic');
  });
});
