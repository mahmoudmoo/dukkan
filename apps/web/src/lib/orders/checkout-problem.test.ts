import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { cartReviewHref, checkoutProblem } from './checkout-problem';

const refused = (status: number, code: string, ids: string[] = []) =>
  new ApiRequestError(
    status,
    code,
    ids.map((id) => ({ path: 'productId', message: id })),
  );

describe('checkoutProblem', () => {
  it('sends sold-out and changed carts back to the cart with their product ids', () => {
    expect(checkoutProblem(refused(409, 'OUT_OF_STOCK', ['pa', 'pb']))).toEqual({
      kind: 'cart',
      key: 'outOfStock',
      productIds: ['pa', 'pb'],
    });
    expect(checkoutProblem(refused(409, 'CART_CHANGED', ['pa']))).toEqual({
      kind: 'cart',
      key: 'cartChanged',
      productIds: ['pa'],
    });
  });

  it('ignores details that are not product ids', () => {
    const error = new ApiRequestError(409, 'OUT_OF_STOCK', [{ path: 'quantity', message: '3' }]);
    expect(checkoutProblem(error)).toEqual({ kind: 'cart', key: 'outOfStock', productIds: [] });
  });

  it.each([
    [402, 'PAYMENT_DECLINED', 'declined'],
    [400, 'CART_EMPTY', 'cartEmpty'],
    [422, 'IDEMPOTENCY_MISMATCH', 'alreadyPlaced'],
    [429, 'RATE_LIMITED', 'rateLimited'],
    [403, 'FORBIDDEN', 'adminAccount'],
    [400, 'VALIDATION_ERROR', 'generic'],
    [500, 'INTERNAL_ERROR', 'network'],
    [503, 'UNKNOWN', 'network'],
  ])('maps %i %s to the %s message', (status, code, key) => {
    expect(checkoutProblem(refused(status, code))).toEqual({ kind: 'message', key });
  });

  it('treats an ended session as signed out', () => {
    expect(checkoutProblem(refused(401, 'UNAUTHORIZED'))).toEqual({ kind: 'signedOut' });
  });

  it('treats a request that never reached the API as a network error', () => {
    expect(checkoutProblem(new TypeError('Failed to fetch'))).toEqual({
      kind: 'message',
      key: 'network',
    });
  });
});

describe('cartReviewHref', () => {
  it('links to the cart with the products to look at', () => {
    expect(cartReviewHref(['pa', 'p b'])).toBe('/cart?review=pa,p%20b');
  });

  it('links to the plain cart when there is nothing to mark', () => {
    expect(cartReviewHref([])).toBe('/cart');
  });
});
