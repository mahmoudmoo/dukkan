import { verify } from 'argon2';

import {
  DEMO_ADMIN,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_SHOPPER,
} from '../../prisma/seed/catalog-data';
import { seedDemo } from '../../prisma/seed/seed-demo';
import { normalizeText } from '../../src/common/text/normalize';
import { useTestDatabase } from '../db';

// Generated per run: proves the passwords come from the caller, not from the code.
const ADMIN_PASSWORD = `admin-${Math.random().toString(36).slice(2)}-pw`;
const SHOPPER_PASSWORD = `shopper-${Math.random().toString(36).slice(2)}-pw`;
const NOW = new Date('2026-12-16T12:00:00Z');

describe('seedDemo (integration)', () => {
  const db = useTestDatabase();
  const run = (): ReturnType<typeof seedDemo> =>
    seedDemo({
      prisma: db.prisma,
      adminPassword: ADMIN_PASSWORD,
      shopperPassword: SHOPPER_PASSWORD,
      now: NOW,
    });

  const counts = async (): Promise<number[]> =>
    Promise.all([
      db.prisma.category.count(),
      db.prisma.product.count(),
      db.prisma.user.count(),
      db.prisma.order.count(),
      db.prisma.orderItem.count(),
    ]);

  it('seeds the 4 categories and 13 prototype products, embeddings pending', async () => {
    await expect(run()).resolves.toEqual({ categories: 4, products: 13, users: 2, orders: 2 });

    const categories = await db.prisma.category.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(categories.map((category) => category.key)).toEqual(
      DEMO_CATEGORIES.map((category) => category.key),
    );

    const products = await db.prisma.product.findMany({ include: { category: true } });
    expect(products).toHaveLength(DEMO_PRODUCTS.length);
    for (const product of products) {
      expect(product.embeddingStatus).toBe('PENDING');
      expect(product.imageUrl).toMatch(/^\/seed\/p\d+\.jpg$/);
      expect(product.searchText).toContain(normalizeText(product.nameAr));
      expect(product.searchText).toContain(normalizeText(product.nameEn));
    }

    const grinder = products.find((product) => product.slug === 'coffee-grinder');
    expect(grinder).toMatchObject({ nameAr: 'مطحنة قهوة', priceEgp: 1100 });
    expect(grinder?.category.key).toBe('home');
    // Arabic folding: a query typed "مطحنه قهوه" matches the stored text.
    expect(grinder?.searchText).toContain(normalizeText('مطحنه قهوه'));

    const buds = products.find((product) => product.slug === 'sport-buds-pro');
    expect(buds).toMatchObject({ priceEgp: 1299, compareAtPriceEgp: 1550 });
  });

  it('creates the demo admin and shopper with argon2id hashes of the given passwords', async () => {
    await run();

    const admin = await db.prisma.user.findUniqueOrThrow({ where: { email: DEMO_ADMIN.email } });
    const shopper = await db.prisma.user.findUniqueOrThrow({
      where: { email: DEMO_SHOPPER.email },
    });

    expect(admin.role).toBe('ADMIN');
    expect(shopper.role).toBe('CUSTOMER');
    expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(verify(admin.passwordHash ?? '', ADMIN_PASSWORD)).resolves.toBe(true);
    await expect(verify(shopper.passwordHash ?? '', SHOPPER_PASSWORD)).resolves.toBe(true);
    await expect(verify(shopper.passwordHash ?? '', ADMIN_PASSWORD)).resolves.toBe(false);
  });

  it('gives the shopper two past orders with snapshot prices and consistent totals', async () => {
    await run();

    const orders = await db.prisma.order.findMany({
      include: { items: true, user: true },
      orderBy: { createdAt: 'asc' },
    });

    expect(orders.map((order) => [order.number, order.status])).toEqual([
      ['DK-1001', 'DELIVERED'],
      ['DK-1002', 'SHIPPED'],
    ]);
    for (const order of orders) {
      expect(order.user.email).toBe(DEMO_SHOPPER.email);
      expect(order.paymentStatus).toBe('PAID');
      const subtotal = order.items.reduce((sum, item) => sum + item.priceEgp * item.quantity, 0);
      expect(order.subtotalEgp).toBe(subtotal);
      expect(order.totalEgp).toBe(order.subtotalEgp + order.shippingEgp);
      expect(order.createdAt.getTime()).toBeLessThan(NOW.getTime());
    }
    // 1,850 ships free; 830 pays the EGP 50 fee.
    expect(orders.map((order) => order.shippingEgp)).toEqual([0, 50]);
  });

  it('is idempotent: a second run adds nothing and keeps admin edits', async () => {
    await run();
    const before = await counts();
    await db.prisma.product.update({
      where: { slug: 'yoga-mat' },
      data: { priceEgp: 499 },
    });

    await expect(run()).resolves.toEqual({ categories: 0, products: 0, users: 0, orders: 0 });

    await expect(counts()).resolves.toEqual(before);
    await expect(
      db.prisma.product.findUniqueOrThrow({ where: { slug: 'yoga-mat' } }),
    ).resolves.toMatchObject({ priceEgp: 499 });
  });
});
