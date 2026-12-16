import { describe, expect, it } from 'vitest';

import {
  CART_MAX_QUANTITY,
  CartAddItemSchema,
  CartItemParamsSchema,
  CartSchema,
  CartSetQuantitySchema,
} from './cart';

const productId = 'cm0abc123def456ghi789jkl';

describe('CartAddItemSchema', () => {
  it('accepts 1 to 10 units of a product id', () => {
    expect(CartAddItemSchema.safeParse({ productId, quantity: 1 }).success).toBe(true);
    expect(CartAddItemSchema.safeParse({ productId, quantity: CART_MAX_QUANTITY }).success).toBe(
      true,
    );
  });

  it.each([0, 11, 1.5, -1])('refuses quantity %s', (quantity) => {
    expect(CartAddItemSchema.safeParse({ productId, quantity }).success).toBe(false);
  });

  it('refuses a malformed product id and strips unknown keys such as a price', () => {
    expect(CartAddItemSchema.safeParse({ productId: 'DROP TABLE', quantity: 1 }).success).toBe(
      false,
    );
    const parsed = CartAddItemSchema.parse({ productId, quantity: 2, priceEgp: 1 });
    expect(parsed).toEqual({ productId, quantity: 2 });
  });
});

describe('CartSetQuantitySchema', () => {
  it('accepts 0 (remove) up to 10', () => {
    expect(CartSetQuantitySchema.safeParse({ quantity: 0 }).success).toBe(true);
    expect(CartSetQuantitySchema.safeParse({ quantity: 11 }).success).toBe(false);
  });
});

describe('CartItemParamsSchema', () => {
  it('checks the path product id', () => {
    expect(CartItemParamsSchema.safeParse({ productId }).success).toBe(true);
    expect(CartItemParamsSchema.safeParse({ productId: '../x' }).success).toBe(false);
  });
});

describe('CartSchema', () => {
  it('parses an empty cart', () => {
    expect(CartSchema.parse({ items: [], subtotalEgp: 0, itemCount: 0 })).toEqual({
      items: [],
      subtotalEgp: 0,
      itemCount: 0,
    });
  });
});
