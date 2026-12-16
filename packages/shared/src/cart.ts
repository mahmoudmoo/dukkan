import { z } from 'zod';

import { ProductIdSchema } from './catalog';

/** Most units of one product a cart line can hold. */
export const CART_MAX_QUANTITY = 10;
/** Most distinct products one cart can hold (409 `CART_FULL` beyond). */
export const CART_MAX_LINES = 30;
/** A guest cart, and its cookie, is forgotten after this many days without a change. */
export const GUEST_CART_TTL_DAYS = 30;

/**
 * Header every cart write must carry. The cart works with cookies alone (a guest has no
 * session), so on top of the global `Origin` check the API asks for a header a plain HTML form
 * or a cross-site `<img>` can never send, and a cross-site `fetch` can only send after a CORS
 * preflight our allow-list refuses.
 */
export const CART_CSRF_HEADER = 'X-Requested-With';
export const CART_CSRF_VALUE = 'dukkan';

/** `POST /cart/items`: adds to the line if the product is already in the cart. */
export const CartAddItemSchema = z.object({
  productId: ProductIdSchema,
  quantity: z.number().int().min(1).max(CART_MAX_QUANTITY),
});

/** `PATCH /cart/items/:productId`: sets the line's quantity; 0 removes it. */
export const CartSetQuantitySchema = z.object({
  quantity: z.number().int().min(0).max(CART_MAX_QUANTITY),
});

/** Path parameters of `/cart/items/:productId`. */
export const CartItemParamsSchema = z.object({ productId: ProductIdSchema });

/**
 * One line of the cart, with the product's current price: the cart stores no price, so what
 * the shopper sees is always what they would pay now.
 */
export const CartLineSchema = z.object({
  productId: z.string(),
  slug: z.string(),
  nameAr: z.string(),
  nameEn: z.string(),
  imageUrl: z.string(),
  unitPriceEgp: z.number().int(),
  compareAtPriceEgp: z.number().int().nullable(),
  quantity: z.number().int().min(1),
  /** Units in stock now, so the page can warn when the line asks for more. */
  stock: z.number().int().min(0),
  lineTotalEgp: z.number().int(),
  /** `false` once the product is hidden or sold out; the line then leaves the subtotal. */
  available: z.boolean(),
});

export const CartSchema = z.object({
  items: z.array(CartLineSchema),
  /** Sum of the available lines only. */
  subtotalEgp: z.number().int(),
  /** Units across every line, for the header badge. */
  itemCount: z.number().int(),
});

export type CartAddItemInput = z.infer<typeof CartAddItemSchema>;
export type CartSetQuantityInput = z.infer<typeof CartSetQuantitySchema>;
export type CartLine = z.infer<typeof CartLineSchema>;
export type Cart = z.infer<typeof CartSchema>;
