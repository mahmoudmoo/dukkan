import { describe, expect, it } from 'vitest';

import { AdminOverviewSchema, DemoResetResultSchema, RECENT_ORDERS_COUNT } from './admin';

const order = {
  id: 'o1',
  number: 'DK-1001',
  status: 'NEW',
  paymentStatus: 'PAID',
  totalEgp: 1200,
  itemCount: 2,
  createdAt: '2026-12-17T10:00:00.000Z',
  fullName: 'Mona Samy',
  city: 'Cairo',
};

const overview = {
  salesTodayEgp: 1200,
  ordersToday: 1,
  ordersNew: 1,
  productsLowStock: 0,
  assistantMessagesToday: 4,
  searchesToday: 9,
  recentOrders: [order],
};

describe('AdminOverviewSchema', () => {
  it('accepts an overview', () => {
    expect(AdminOverviewSchema.parse(overview)).toEqual(overview);
  });

  it('refuses negative counts and more recent orders than the table shows', () => {
    expect(AdminOverviewSchema.safeParse({ ...overview, ordersToday: -1 }).success).toBe(false);
    const tooMany = Array.from({ length: RECENT_ORDERS_COUNT + 1 }, () => order);
    expect(AdminOverviewSchema.safeParse({ ...overview, recentOrders: tooMany }).success).toBe(
      false,
    );
  });
});

describe('DemoResetResultSchema', () => {
  it('accepts counts and refuses negative ones', () => {
    const result = { productsRestored: 2, ordersDeleted: 5, sampleOrdersSeeded: 2 };
    expect(DemoResetResultSchema.parse(result)).toEqual(result);
    expect(DemoResetResultSchema.safeParse({ ...result, ordersDeleted: -1 }).success).toBe(false);
  });
});
