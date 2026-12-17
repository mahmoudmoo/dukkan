import { randomBytes } from 'node:crypto';

import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  type Cart,
  type CartAddItemInput,
  CART_MAX_LINES,
  CART_MAX_QUANTITY,
  ErrorCode,
  GUEST_CART_TTL_DAYS,
} from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import { type CartMergeService } from './cart-merge.service';
import {
  type CartLineRecord,
  type CartProductRecord,
  CartRepository,
  type MergedLine,
} from './cart.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Who the cart belongs to: the signed-in account, else the guest cookie (if any). */
export interface Shopper {
  userId?: string | undefined;
  guestCartId?: string | undefined;
}

/**
 * The cart plus what the guest cookie should become: a cart id to (re)set it to, `null` to
 * clear a cookie that points at no cart, `undefined` to leave it alone.
 */
export interface CartResult {
  cart: Cart;
  guestCartId?: string | null;
}

/** A new cart id: 128 random bits, base64url (22 characters). Unguessable, carries no data. */
export function newCartId(): string {
  return randomBytes(16).toString('base64url');
}

/** A line is sellable only while its product is listed and has units left. */
export function isAvailable(line: Pick<CartLineRecord, 'active' | 'stock'>): boolean {
  return line.active && line.stock > 0;
}

/**
 * Prices come from the product now; unavailable lines stay visible but leave the subtotal.
 * `stock` is capped at the most a line can hold, so the cart does not publish inventory levels.
 */
export function toCart(lines: CartLineRecord[]): Cart {
  const items = lines.map((line) => ({
    productId: line.productId,
    slug: line.slug,
    nameAr: line.nameAr,
    nameEn: line.nameEn,
    imageUrl: line.imageUrl,
    unitPriceEgp: line.priceEgp,
    compareAtPriceEgp: line.compareAtPriceEgp,
    quantity: line.quantity,
    stock: Math.min(line.stock, CART_MAX_QUANTITY),
    lineTotalEgp: line.priceEgp * line.quantity,
    available: isAvailable(line),
  }));
  return {
    items,
    subtotalEgp: items.reduce((sum, item) => (item.available ? sum + item.lineTotalEgp : sum), 0),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

/**
 * How the guest's lines land in the account's cart: quantities of the same product add up,
 * capped at 10 and at the units in stock. A line whose product is hidden or sold out keeps its
 * quantity (capped at 10) so nothing is lost; it shows as unavailable. Products new to the
 * account's cart are added only while it has room for another line.
 */
export function mergeLines(
  guestLines: CartLineRecord[],
  userQuantities: ReadonlyMap<string, number>,
): MergedLine[] {
  let lineCount = userQuantities.size;
  const merged: MergedLine[] = [];
  for (const line of guestLines) {
    const existing = userQuantities.get(line.productId);
    if (existing === undefined) {
      if (lineCount >= CART_MAX_LINES) continue;
      lineCount += 1;
    }
    const sum = Math.min((existing ?? 0) + line.quantity, CART_MAX_QUANTITY);
    merged.push({
      productId: line.productId,
      quantity: isAvailable(line) ? Math.min(sum, line.stock) : sum,
    });
  }
  return merged;
}

function productNotFound(): NotFoundException {
  return new NotFoundException({ code: ErrorCode.PRODUCT_NOT_FOUND, message: 'Product not found' });
}

/** The cart of whoever is shopping: a guest (cookie) or a signed-in account. */
@Injectable()
export class CartService implements CartMergeService {
  constructor(
    private readonly carts: CartRepository,
    private readonly clock: Clock,
  ) {}

  /** Reading is not activity: the cookie is only cleared when it points at no cart. */
  async view(shopper: Shopper): Promise<CartResult> {
    const cartId = await this.existingCartId(shopper);
    if (cartId !== null) return { cart: toCart(await this.carts.lines(cartId)) };
    return { cart: toCart([]), ...this.cookieFor(shopper, null) };
  }

  /**
   * Adds units of a product; a product already in the cart gets the units added to its line.
   * The line is capped at 10 and at the units in stock.
   *
   * @throws NotFoundException 404 `PRODUCT_NOT_FOUND` for an unknown or hidden product.
   * @throws ConflictException 409 `OUT_OF_STOCK` when no unit is left, 409 `CART_FULL` for a
   * 31st product.
   */
  async addItem(shopper: Shopper, input: CartAddItemInput): Promise<CartResult> {
    const product = await this.sellableProduct(input.productId);
    const cartId = await this.cartIdForWrite(shopper);
    const existing = await this.carts.findLineQuantity(cartId, product.id);
    if (existing === null && (await this.carts.countLines(cartId)) >= CART_MAX_LINES) {
      throw new ConflictException({
        code: ErrorCode.CART_FULL,
        message: `A cart holds at most ${CART_MAX_LINES} different products`,
      });
    }
    const quantity = Math.min((existing ?? 0) + input.quantity, CART_MAX_QUANTITY, product.stock);
    await this.carts.setLine(cartId, product.id, quantity);
    return this.result(shopper, cartId);
  }

  /**
   * Sets a line's quantity (capped at the units in stock); 0 removes the line.
   *
   * @throws NotFoundException 404 `PRODUCT_NOT_FOUND` when the product is not in this cart, or
   * is hidden and the quantity is not 0.
   * @throws ConflictException 409 `OUT_OF_STOCK` when no unit is left and the quantity is not 0.
   */
  async setQuantity(shopper: Shopper, productId: string, quantity: number): Promise<CartResult> {
    const cartId = await this.existingCartId(shopper);
    if (cartId === null || (await this.carts.findLineQuantity(cartId, productId)) === null) {
      throw productNotFound();
    }
    if (quantity === 0) {
      await this.carts.deleteLine(cartId, productId);
    } else {
      const product = await this.sellableProduct(productId);
      await this.carts.setLine(cartId, productId, Math.min(quantity, product.stock));
    }
    return this.result(shopper, cartId);
  }

  /** Removes a product from the cart; removing one that is not there is not an error. */
  async removeItem(shopper: Shopper, productId: string): Promise<CartResult> {
    const cartId = await this.existingCartId(shopper);
    if (cartId !== null) await this.carts.deleteLine(cartId, productId);
    return this.result(shopper, cartId);
  }

  async clear(shopper: Shopper): Promise<CartResult> {
    const cartId = await this.existingCartId(shopper);
    if (cartId !== null) await this.carts.clear(cartId);
    return this.result(shopper, cartId);
  }

  /**
   * Called by auth right after a sign-in, with the account from the database and the guest
   * cookie. The guest cart is folded into the account's cart (see {@link mergeLines}) and
   * deleted; the caller then clears the cookie. A missing or expired guest cart is a no-op.
   */
  async mergeGuestCart(userId: string, guestCartId: string | undefined): Promise<void> {
    if (guestCartId === undefined) return;
    const guestId = await this.carts.findGuestCartId(guestCartId, this.guestActiveSince());
    if (guestId === null) return;
    const guestLines = await this.carts.lines(guestId);
    if (guestLines.length === 0) {
      await this.carts.deleteGuestCart(guestId);
      return;
    }
    const userCartId = await this.carts.ensureUserCart(userId, newCartId());
    const userLines = await this.carts.lines(userCartId);
    const userQuantities = new Map(userLines.map((line) => [line.productId, line.quantity]));
    await this.carts.mergeInto(guestId, userCartId, mergeLines(guestLines, userQuantities));
  }

  /**
   * The shopper's cart id, creating a guest cart when they have none (the assistant ties its
   * conversation and proposals to it). `guestCartId` is what the guest cookie should be set to.
   */
  async ensureCart(
    shopper: Shopper,
  ): Promise<{ cartId: string } & Pick<CartResult, 'guestCartId'>> {
    const cartId = await this.cartIdForWrite(shopper);
    return { cartId, ...this.cookieFor(shopper, cartId) };
  }

  /** The shopper's existing cart id, or `null`: never creates one. */
  findCartId(shopper: Shopper): Promise<string | null> {
    return this.existingCartId(shopper);
  }

  /** @throws 404 `PRODUCT_NOT_FOUND` (unknown or hidden), 409 `OUT_OF_STOCK` (no unit left). */
  private async sellableProduct(productId: string): Promise<CartProductRecord> {
    const product = await this.carts.findProduct(productId);
    if (!product?.active) throw productNotFound();
    if (product.stock === 0) {
      throw new ConflictException({ code: ErrorCode.OUT_OF_STOCK, message: 'Out of stock' });
    }
    return product;
  }

  /** The shopper's cart if they have one; a signed-in shopper's guest cookie is ignored. */
  private existingCartId(shopper: Shopper): Promise<string | null> {
    if (shopper.userId !== undefined) return this.carts.findUserCartId(shopper.userId);
    if (shopper.guestCartId === undefined) return Promise.resolve(null);
    return this.carts.findGuestCartId(shopper.guestCartId, this.guestActiveSince());
  }

  /** The shopper's cart, created on their first write. */
  private async cartIdForWrite(shopper: Shopper): Promise<string> {
    if (shopper.userId !== undefined) return this.carts.ensureUserCart(shopper.userId, newCartId());
    const existing = await this.existingCartId(shopper);
    if (existing !== null) return existing;
    const id = newCartId();
    await this.carts.createGuestCart(id);
    return id;
  }

  private async result(shopper: Shopper, cartId: string | null): Promise<CartResult> {
    const cart = cartId === null ? toCart([]) : toCart(await this.carts.lines(cartId));
    return { cart, ...this.cookieFor(shopper, cartId) };
  }

  /**
   * After a write, guests get their cookie re-set (so it lives 30 days from the last change, like
   * the cart) or cleared when it points at no cart. Accounts never get one.
   */
  private cookieFor(shopper: Shopper, cartId: string | null): Pick<CartResult, 'guestCartId'> {
    if (shopper.userId !== undefined) return {};
    if (cartId !== null) return { guestCartId: cartId };
    return shopper.guestCartId === undefined ? {} : { guestCartId: null };
  }

  private guestActiveSince(): Date {
    return new Date(this.clock.now().getTime() - GUEST_CART_TTL_DAYS * DAY_MS);
  }
}
