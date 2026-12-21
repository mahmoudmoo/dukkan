import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  ADMIN_ORDER_PAGE_SIZE,
  type AdminOrderListQuery,
  type AdminOrderPage,
  type AdminOrderSummary,
  canMoveOrder,
  ErrorCode,
  ORDER_PAGE_SIZE,
  type OrderDetail,
  type OrderListQuery,
  type OrderPage,
  type OrderStatus,
} from '@dukkan/shared';

import { CatalogCache } from '../cache/catalog-cache';
import { totalPagesOf } from '../catalog/product-mappers';
import { toAdminOrderSummary, toOrderDetail, toOrderSummary } from './order-mappers';
import { OrdersRepository } from './orders.repository';

const notFound = () =>
  new NotFoundException({ code: ErrorCode.ORDER_NOT_FOUND, message: 'Order not found.' });

/**
 * Reading orders (a shopper sees only their own) and moving them along (admins). Authorization
 * by role is done by `@Roles` on the controllers; ownership is enforced here by always querying
 * with the signed-in user's id.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly cache: CatalogCache,
  ) {}

  async listMine(userId: string, query: OrderListQuery): Promise<OrderPage> {
    const { items, total } = await this.orders.listForUser(userId, query.page, ORDER_PAGE_SIZE);
    return {
      items: items.map(toOrderSummary),
      page: query.page,
      pageSize: ORDER_PAGE_SIZE,
      total,
      totalPages: totalPagesOf(total, ORDER_PAGE_SIZE),
    };
  }

  /** @throws NotFoundException 404 `ORDER_NOT_FOUND`, also for another shopper's order. */
  async getMine(userId: string, id: string): Promise<OrderDetail> {
    const order = await this.orders.findForUser(userId, id);
    if (!order) throw notFound();
    return toOrderDetail(order);
  }

  /**
   * Any shopper's order with its lines and shipping address, for the admin's expanded row.
   *
   * @throws NotFoundException 404 `ORDER_NOT_FOUND`.
   */
  async getAny(id: string): Promise<OrderDetail> {
    const order = await this.orders.findById(id);
    if (!order) throw notFound();
    return toOrderDetail(order);
  }

  async listAll(query: AdminOrderListQuery): Promise<AdminOrderPage> {
    const { items, total } = await this.orders.listAll(
      query.status,
      query.page,
      ADMIN_ORDER_PAGE_SIZE,
    );
    return {
      items: items.map(toAdminOrderSummary),
      page: query.page,
      pageSize: ADMIN_ORDER_PAGE_SIZE,
      total,
      totalPages: totalPagesOf(total, ADMIN_ORDER_PAGE_SIZE),
    };
  }

  /**
   * Moves an order along `NEW → SHIPPED → DELIVERED`, or cancels a `NEW` order and puts its units
   * back in stock.
   *
   * @throws NotFoundException 404 `ORDER_NOT_FOUND`.
   * @throws ConflictException 409 `INVALID_STATUS_TRANSITION` for any other move, including one
   *   that another admin's change made invalid a moment ago.
   */
  async changeStatus(id: string, to: OrderStatus): Promise<AdminOrderSummary> {
    const from = await this.orders.findStatus(id);
    if (from === null) throw notFound();
    const invalid = () =>
      new ConflictException({
        code: ErrorCode.INVALID_STATUS_TRANSITION,
        message: `An order that is ${from} cannot become ${to}.`,
      });
    if (!canMoveOrder(from, to)) throw invalid();
    const moved = await this.orders.moveStatus(id, from, to, to === 'CANCELLED');
    if (!moved) throw invalid();
    // A cancel put units back in stock, which the storefront shows.
    if (to === 'CANCELLED') await this.cache.invalidate();
    return toAdminOrderSummary(moved);
  }
}
