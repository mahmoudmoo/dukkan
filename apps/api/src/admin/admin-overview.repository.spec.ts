import { ADMIN_LOW_STOCK_THRESHOLD } from '@dukkan/shared';

import { AdminOverviewRepository } from './admin-overview.repository';

import type { PrismaService } from '../database/prisma.service';

const day = { start: new Date('2026-12-16T22:00:00Z'), end: new Date('2026-12-17T22:00:00Z') };
const today = { gte: day.start, lt: day.end };

function setup(sum: number | null = 4350) {
  const order = {
    aggregate: jest.fn().mockResolvedValue({ _sum: { totalEgp: sum } }),
    count: jest.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(2),
    findMany: jest.fn().mockResolvedValue([]),
  };
  const product = { count: jest.fn().mockResolvedValue(1) };
  const assistantMessage = { count: jest.fn().mockResolvedValue(12) };
  const searchLog = { count: jest.fn().mockResolvedValue(40) };
  const $transaction = jest.fn((calls: Promise<unknown>[]) => Promise.all(calls));
  const prisma = { order, product, assistantMessage, searchLog, $transaction };
  return {
    repository: new AdminOverviewRepository(prisma as unknown as PrismaService),
    order,
    product,
    assistantMessage,
    searchLog,
    $transaction,
  };
}

describe('AdminOverviewRepository (unit)', () => {
  it('takes every count in one snapshot, each over the right rows', async () => {
    const { repository, order, product, assistantMessage, searchLog, $transaction } = setup();

    await expect(repository.counts(day)).resolves.toEqual({
      salesTodayEgp: 4350,
      ordersToday: 3,
      ordersNew: 2,
      productsLowStock: 1,
      assistantMessagesToday: 12,
      searchesToday: 40,
    });

    expect($transaction).toHaveBeenCalledTimes(1);
    expect(order.aggregate).toHaveBeenCalledWith({
      where: { createdAt: today, status: { not: 'CANCELLED' } },
      _sum: { totalEgp: true },
    });
    expect(order.count).toHaveBeenNthCalledWith(1, { where: { createdAt: today } });
    expect(order.count).toHaveBeenNthCalledWith(2, { where: { status: 'NEW' } });
    expect(product.count).toHaveBeenCalledWith({
      where: { active: true, stock: { lte: ADMIN_LOW_STOCK_THRESHOLD } },
    });
    expect(assistantMessage.count).toHaveBeenCalledWith({
      where: { role: 'USER', createdAt: today },
    });
    expect(searchLog.count).toHaveBeenCalledWith({ where: { createdAt: today } });
  });

  it('reports 0 sales on a day with no orders', async () => {
    const { repository } = setup(null);
    await expect(repository.counts(day)).resolves.toMatchObject({ salesTodayEgp: 0 });
  });

  it('lists the newest orders first', async () => {
    const { repository, order } = setup();
    await repository.recentOrders(5);
    expect(order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5 }),
    );
  });
});
