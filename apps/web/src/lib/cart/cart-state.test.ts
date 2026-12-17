import { describe, expect, it } from 'vitest';

import { cartLine, cartWith } from '@/test/fixtures';

import { addToCart, EMPTY_CART, lineMax, setLineQuantity } from './cart-state';

const buds = cartLine({ productId: 'p-buds', quantity: 2, unitPriceEgp: 100 });
const mat = cartLine({ productId: 'p-mat', quantity: 1, unitPriceEgp: 50, stock: 3 });

describe('lineMax', () => {
  it('is 10, or the units in stock when fewer, and never below 1', () => {
    expect(lineMax({ stock: 25 })).toBe(10);
    expect(lineMax({ stock: 3 })).toBe(3);
    expect(lineMax({ stock: 0 })).toBe(1);
  });
});

describe('setLineQuantity', () => {
  it('changes one line and recomputes the totals', () => {
    const cart = setLineQuantity(cartWith([buds, mat]), 'p-buds', 4);
    expect(cart.items[0]).toMatchObject({ quantity: 4, lineTotalEgp: 400 });
    expect(cart).toMatchObject({ subtotalEgp: 450, itemCount: 5 });
  });

  it('caps the quantity at what the line can hold', () => {
    const cart = setLineQuantity(cartWith([mat]), 'p-mat', 9);
    expect(cart.items[0]?.quantity).toBe(3);
  });

  it('removes the line at 0', () => {
    const cart = setLineQuantity(cartWith([buds, mat]), 'p-buds', 0);
    expect(cart.items.map((line) => line.productId)).toEqual(['p-mat']);
    expect(cart).toMatchObject({ subtotalEgp: 50, itemCount: 1 });
  });

  it('leaves an unavailable line out of the subtotal but in the count', () => {
    const gone = cartLine({ productId: 'p-gone', quantity: 1, unitPriceEgp: 70, available: false });
    const cart = setLineQuantity(cartWith([buds, gone]), 'p-buds', 1);
    expect(cart).toMatchObject({ subtotalEgp: 100, itemCount: 2 });
  });
});

describe('addToCart', () => {
  it('grows a line that is already in the cart', () => {
    const cart = addToCart(cartWith([buds]), 'p-buds', 3);
    expect(cart.items[0]?.quantity).toBe(5);
    expect(cart.itemCount).toBe(5);
  });

  it('only counts a new product until the API answers with its line', () => {
    const cart = addToCart(EMPTY_CART, 'p-new', 2);
    expect(cart).toEqual({ items: [], subtotalEgp: 0, itemCount: 2 });
  });
});
