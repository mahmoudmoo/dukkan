import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

/** A cart line joined with its product's current state (the cart itself stores no price). */
export interface CartLineRecord {
  productId: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  imageUrl: string;
  priceEgp: number;
  compareAtPriceEgp: number | null;
  stock: number;
  active: boolean;
  quantity: number;
}

/** What adding to the cart needs to know about a product. */
export interface CartProductRecord {
  id: string;
  active: boolean;
  stock: number;
}

/** One line to write when a guest cart merges into an account's cart. */
export interface MergedLine {
  productId: string;
  quantity: number;
}

/**
 * The only layer that touches carts in the database. Every method takes the cart id the service
 * resolved from the verified session or the guest cookie, never an id from the request body.
 */
@Injectable()
export class CartRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** A guest cart (one no account owns) changed at or after `activeSince`, else `null`. */
  async findGuestCartId(id: string, activeSince: Date): Promise<string | null> {
    const cart = await this.prisma.cart.findFirst({
      where: { id, userId: null, updatedAt: { gte: activeSince } },
      select: { id: true },
    });
    return cart?.id ?? null;
  }

  async findUserCartId(userId: string): Promise<string | null> {
    const cart = await this.prisma.cart.findUnique({ where: { userId }, select: { id: true } });
    return cart?.id ?? null;
  }

  /** The account's cart, created with `newId` if it has none (safe under concurrent calls). */
  async ensureUserCart(userId: string, newId: string): Promise<string> {
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      create: { id: newId, userId },
      update: {},
      select: { id: true },
    });
    return cart.id;
  }

  async createGuestCart(id: string): Promise<void> {
    await this.prisma.cart.create({ data: { id } });
  }

  /** The cart's lines in the order they were added. */
  async lines(cartId: string): Promise<CartLineRecord[]> {
    const items = await this.prisma.cartItem.findMany({
      where: { cartId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        quantity: true,
        product: {
          select: {
            id: true,
            slug: true,
            nameAr: true,
            nameEn: true,
            imageUrl: true,
            priceEgp: true,
            compareAtPriceEgp: true,
            stock: true,
            active: true,
          },
        },
      },
    });
    return items.map(({ quantity, product: { id, ...product } }) => ({
      productId: id,
      ...product,
      quantity,
    }));
  }

  findProduct(productId: string): Promise<CartProductRecord | null> {
    return this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, active: true, stock: true },
    });
  }

  async findLineQuantity(cartId: string, productId: string): Promise<number | null> {
    const line = await this.prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId, productId } },
      select: { quantity: true },
    });
    return line?.quantity ?? null;
  }

  countLines(cartId: string): Promise<number> {
    return this.prisma.cartItem.count({ where: { cartId } });
  }

  /** Sets the line's quantity, creating the line if needed; also marks the cart as active. */
  async setLine(cartId: string, productId: string, quantity: number): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.cartItem.upsert({
        where: { cartId_productId: { cartId, productId } },
        create: { cartId, productId, quantity },
        update: { quantity },
      }),
      this.touch(cartId),
    ]);
  }

  async deleteLine(cartId: string, productId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.cartItem.deleteMany({ where: { cartId, productId } }),
      this.touch(cartId),
    ]);
  }

  async clear(cartId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.cartItem.deleteMany({ where: { cartId } }),
      this.touch(cartId),
    ]);
  }

  /**
   * Writes the merged lines into the account's cart and deletes the guest cart, in one
   * transaction: either the shopper keeps everything in their account or nothing changed.
   */
  async mergeInto(guestCartId: string, userCartId: string, lines: MergedLine[]): Promise<void> {
    await this.prisma.$transaction([
      ...lines.map(({ productId, quantity }) =>
        this.prisma.cartItem.upsert({
          where: { cartId_productId: { cartId: userCartId, productId } },
          create: { cartId: userCartId, productId, quantity },
          update: { quantity },
        }),
      ),
      this.touch(userCartId),
      this.prisma.cart.deleteMany({ where: { id: guestCartId, userId: null } }),
    ]);
  }

  /** Deletes a guest cart (never an account's: the `userId: null` scope is part of the key). */
  async deleteGuestCart(id: string): Promise<void> {
    await this.prisma.cart.deleteMany({ where: { id, userId: null } });
  }

  /** Bumps `updatedAt`, which is how a guest cart's 30 days of inactivity are counted. */
  private touch(cartId: string) {
    return this.prisma.cart.update({
      where: { id: cartId },
      data: { updatedAt: new Date() },
      select: { id: true },
    });
  }
}
