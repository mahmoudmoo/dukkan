import { Injectable } from '@nestjs/common';

import type { OrderStatus, PaymentStatus } from '@dukkan/shared';

import { PrismaService } from '../database/prisma.service';

import type { Prisma } from '../generated/prisma/client';

/** How long a checkout transaction may run (stock locks are held until it ends). */
const CHECKOUT_TIMEOUT_MS = 15_000;
/** How long a checkout waits for a free connection before giving up (then 503). */
const CHECKOUT_MAX_WAIT_MS = 5_000;

const ORDER_ITEM_SELECT = {
  productId: true,
  nameAr: true,
  nameEn: true,
  imageUrl: true,
  priceEgp: true,
  quantity: true,
} as const;

const ORDER_SELECT = {
  id: true,
  number: true,
  userId: true,
  status: true,
  paymentStatus: true,
  subtotalEgp: true,
  shippingEgp: true,
  totalEgp: true,
  fullName: true,
  phone: true,
  city: true,
  address: true,
  cardBrand: true,
  cardLast4: true,
  requestHash: true,
  createdAt: true,
  items: { select: ORDER_ITEM_SELECT, orderBy: { nameEn: 'asc' } },
} as const;

export const ORDER_SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  paymentStatus: true,
  totalEgp: true,
  fullName: true,
  city: true,
  createdAt: true,
  items: { select: { quantity: true } },
} as const;

export interface OrderItemRecord {
  productId: string;
  nameAr: string;
  nameEn: string;
  imageUrl: string;
  priceEgp: number;
  quantity: number;
}

export interface OrderRecord {
  id: string;
  number: string;
  userId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalEgp: number;
  shippingEgp: number;
  totalEgp: number;
  fullName: string;
  phone: string;
  city: string;
  address: string;
  cardBrand: string | null;
  cardLast4: string | null;
  requestHash: string;
  createdAt: Date;
  items: OrderItemRecord[];
}

export interface OrderSummaryRecord {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  totalEgp: number;
  fullName: string;
  city: string;
  createdAt: Date;
  items: { quantity: number }[];
}

/** A cart line as checkout reads it, before any stock is taken. */
export interface CheckoutCartLine {
  productId: string;
  quantity: number;
  active: boolean;
}

/** The product as it was when its units were taken: the order's snapshot. */
export interface ReservedProduct {
  id: string;
  nameAr: string;
  nameEn: string;
  priceEgp: number;
  imageUrl: string;
}

export interface NewOrder {
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  subtotalEgp: number;
  shippingEgp: number;
  totalEgp: number;
  fullName: string;
  phone: string;
  city: string;
  address: string;
  paymentRef: string;
  cardBrand: string;
  cardLast4: string;
  items: OrderItemRecord[];
}

export interface Page<T> {
  items: T[];
  total: number;
}

/**
 * The database side of one checkout, bound to a single transaction: everything it writes is
 * committed together or not at all.
 */
export interface CheckoutTransaction {
  /** Serializes this shopper's checkouts until the transaction ends (see {@link lockShopper}). */
  lockShopper(userId: string): Promise<void>;
  findByIdempotencyKey(userId: string, idempotencyKey: string): Promise<OrderRecord | null>;
  /** The shopper's cart id and lines, or `null` when they have no cart. */
  cart(userId: string): Promise<{ id: string; lines: CheckoutCartLine[] } | null>;
  /**
   * Takes `quantity` units of an active product if that many are left, and returns the product
   * as it is now; `null` when there are not enough units (nothing is taken then).
   */
  reserveStock(productId: string, quantity: number): Promise<ReservedProduct | null>;
  createOrder(order: NewOrder): Promise<OrderRecord>;
  clearCart(cartId: string): Promise<void>;
}

class PrismaCheckoutTransaction implements CheckoutTransaction {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  /**
   * A transaction-level advisory lock keyed by the shopper: two checkouts by the same shopper
   * (a double click, or a retry racing the first request) run one after the other, so the second
   * one sees the first one's order and replays it instead of charging again. Released at commit
   * or rollback, so it also works through a transaction-mode connection pooler.
   */
  async lockShopper(userId: string): Promise<void> {
    const key = `checkout:${userId}`;
    await this.tx
      .$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  findByIdempotencyKey(userId: string, idempotencyKey: string): Promise<OrderRecord | null> {
    return this.tx.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: ORDER_SELECT,
    });
  }

  async cart(userId: string): Promise<{ id: string; lines: CheckoutCartLine[] } | null> {
    const cart = await this.tx.cart.findUnique({
      where: { userId },
      select: {
        id: true,
        items: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { productId: true, quantity: true, product: { select: { active: true } } },
        },
      },
    });
    if (!cart) return null;
    return {
      id: cart.id,
      lines: cart.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        active: item.product.active,
      })),
    };
  }

  /**
   * One conditional `UPDATE`: Postgres locks the row, re-checks `stock >= quantity` against the
   * committed value and only then subtracts, so two shoppers racing for the last unit can never
   * both get it (the loser's update matches no row). The `CHECK (stock >= 0)` constraint is the
   * last line of defence. `RETURNING` reads name, price and photo under the same lock.
   */
  async reserveStock(productId: string, quantity: number): Promise<ReservedProduct | null> {
    const rows = await this.tx.$queryRaw<ReservedProduct[]>`
      UPDATE "Product"
      SET "stock" = "stock" - ${quantity}
      WHERE "id" = ${productId} AND "active" AND "stock" >= ${quantity}
      RETURNING "id", "nameAr", "nameEn", "priceEgp", "imageUrl"`;
    return rows[0] ?? null;
  }

  createOrder({ items, ...order }: NewOrder): Promise<OrderRecord> {
    return this.tx.order.create({
      data: { ...order, status: 'NEW', paymentStatus: 'PAID', items: { create: items } },
      select: ORDER_SELECT,
    });
  }

  async clearCart(cartId: string): Promise<void> {
    await this.tx.cartItem.deleteMany({ where: { cartId } });
  }
}

/** The only layer that touches orders in the database. */
@Injectable()
export class OrdersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Runs one checkout in a single transaction; a thrown error rolls every write back. */
  runCheckout<T>(work: (tx: CheckoutTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(new PrismaCheckoutTransaction(tx)), {
      timeout: CHECKOUT_TIMEOUT_MS,
      maxWait: CHECKOUT_MAX_WAIT_MS,
    });
  }

  /** The shopper's own orders, newest first. */
  async listForUser(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<Page<OrderSummaryRecord>> {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: ORDER_SUMMARY_SELECT,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  /** The order only if it belongs to `userId`, so nobody can read another shopper's order. */
  findForUser(userId: string, id: string): Promise<OrderRecord | null> {
    return this.prisma.order.findFirst({ where: { id, userId }, select: ORDER_SELECT });
  }

  /** Any order by id, with its lines and shipping details (admin). */
  findById(id: string): Promise<OrderRecord | null> {
    return this.prisma.order.findUnique({ where: { id }, select: ORDER_SELECT });
  }

  /** Every order (admin), newest first, optionally of one status. */
  async listAll(
    status: OrderStatus | undefined,
    page: number,
    pageSize: number,
  ): Promise<Page<OrderSummaryRecord>> {
    const where = status === undefined ? {} : { status };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: ORDER_SUMMARY_SELECT,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  async findStatus(id: string): Promise<OrderStatus | null> {
    const order = await this.prisma.order.findUnique({ where: { id }, select: { status: true } });
    return order?.status ?? null;
  }

  /**
   * Moves an order from `from` to `to` only if it is still in `from` (another admin may have
   * moved it meanwhile); returns `null` when it was not. With `restock`, the order's units go
   * back to their products in the same transaction.
   */
  moveStatus(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    restock: boolean,
  ): Promise<OrderSummaryRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const moved = await tx.order.updateMany({
        where: { id, status: from },
        data: { status: to },
      });
      if (moved.count === 0) return null;
      if (restock) {
        const items = await tx.orderItem.findMany({
          where: { orderId: id },
          orderBy: { productId: 'asc' },
          select: { productId: true, quantity: true },
        });
        for (const item of items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
      }
      return tx.order.findUniqueOrThrow({ where: { id }, select: ORDER_SUMMARY_SELECT });
    });
  }
}
