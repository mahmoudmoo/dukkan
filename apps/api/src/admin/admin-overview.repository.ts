import { Inject, Injectable } from '@nestjs/common';

import { ADMIN_LOW_STOCK_THRESHOLD } from '@dukkan/shared';

import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';
import { ORDER_SUMMARY_SELECT, type OrderSummaryRecord } from '../orders/orders.repository';

import type { InstantRange } from '../common/time/store-day';

/** The overview's numbers for one store day, before they are shaped for the API. */
export interface OverviewCounts {
  salesTodayEgp: number;
  ordersToday: number;
  ordersNew: number;
  productsLowStock: number;
  assistantMessagesToday: number;
  searchesToday: number;
}

/** Read-only counts behind `GET /admin/overview`, all taken in one snapshot. */
@Injectable()
export class AdminOverviewRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  async counts(day: InstantRange): Promise<OverviewCounts> {
    const today = { gte: day.start, lt: day.end };
    const [sales, ordersToday, ordersNew, productsLowStock, assistantMessagesToday, searches] =
      await this.prisma.$transaction([
        this.prisma.order.aggregate({
          where: { createdAt: today, status: { not: 'CANCELLED' } },
          _sum: { totalEgp: true },
        }),
        this.prisma.order.count({ where: { createdAt: today } }),
        this.prisma.order.count({ where: { status: 'NEW' } }),
        this.prisma.product.count({
          where: { active: true, stock: { lte: ADMIN_LOW_STOCK_THRESHOLD } },
        }),
        this.prisma.assistantMessage.count({ where: { role: 'USER', createdAt: today } }),
        this.prisma.searchLog.count({ where: { createdAt: today } }),
      ]);
    return {
      salesTodayEgp: sales._sum.totalEgp ?? 0,
      ordersToday,
      ordersNew,
      productsLowStock,
      assistantMessagesToday,
      searchesToday: searches,
    };
  }

  /** The newest orders, newest first. */
  recentOrders(limit: number): Promise<OrderSummaryRecord[]> {
    return this.prisma.order.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: ORDER_SUMMARY_SELECT,
    });
  }
}
