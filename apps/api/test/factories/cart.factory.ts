import { randomBytes } from 'node:crypto';

import {
  type Cart,
  type CartItem,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';

/** A cart id like the app makes: 128 random bits, base64url. */
export function newCartId(): string {
  return randomBytes(16).toString('base64url');
}

/** An anonymous cart unless `userId` is given. */
export function createCart(
  prisma: PrismaClient,
  overrides: Partial<Prisma.CartUncheckedCreateInput> = {},
): Promise<Cart> {
  return prisma.cart.create({ data: { id: newCartId(), ...overrides } });
}

export function addCartItem(
  prisma: PrismaClient,
  cartId: string,
  productId: string,
  quantity = 1,
): Promise<CartItem> {
  return prisma.cartItem.create({ data: { cartId, productId, quantity } });
}
