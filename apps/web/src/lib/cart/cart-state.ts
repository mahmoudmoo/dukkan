import { CART_MAX_QUANTITY, type Cart, type CartLine } from '@dukkan/shared';

export const EMPTY_CART: Cart = { items: [], subtotalEgp: 0, itemCount: 0 };

/** Recomputes the totals the API would send, so an optimistic cart reads the same as a real one. */
function withTotals(items: CartLine[]): Cart {
  return {
    items,
    subtotalEgp: items.reduce((sum, line) => (line.available ? sum + line.lineTotalEgp : sum), 0),
    itemCount: items.reduce((sum, line) => sum + line.quantity, 0),
  };
}

/** The most a line can hold: 10, or fewer when fewer are in stock. */
export function lineMax(line: Pick<CartLine, 'stock'>): number {
  return Math.max(1, Math.min(CART_MAX_QUANTITY, line.stock));
}

/** A line's quantity set to `quantity` (0 removes it), as the API will answer. */
export function setLineQuantity(cart: Cart, productId: string, quantity: number): Cart {
  const items = cart.items.flatMap((line) => {
    if (line.productId !== productId) return [line];
    if (quantity <= 0) return [];
    const next = Math.min(quantity, lineMax(line));
    return [{ ...line, quantity: next, lineTotalEgp: line.unitPriceEgp * next }];
  });
  return withTotals(items);
}

/**
 * The cart right after "add": a line already in the cart grows (capped like the API caps it); a
 * new product only counts in the badge until the API answers with its line.
 */
export function addToCart(cart: Cart, productId: string, quantity: number): Cart {
  const existing = cart.items.find((line) => line.productId === productId);
  if (existing) return setLineQuantity(cart, productId, existing.quantity + quantity);
  return { ...cart, itemCount: cart.itemCount + quantity };
}
