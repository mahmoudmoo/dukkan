import { OrdersRepository } from './orders.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const order = {
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({ id: 'o1' }),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'o1', status: 'CANCELLED' }),
  };
  const orderItem = {
    findMany: jest.fn().mockResolvedValue([
      { productId: 'pa', quantity: 2 },
      { productId: 'pb', quantity: 1 },
    ]),
  };
  const product = { update: jest.fn().mockResolvedValue({}) };
  const cart = { findUnique: jest.fn().mockResolvedValue(null) };
  const cartItem = { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) };
  const $queryRaw = jest.fn().mockResolvedValue([]);
  const tx = { order, orderItem, product, cart, cartItem, $queryRaw };
  const $transaction = jest.fn((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (client: typeof tx) => Promise<unknown>)(tx)
      : Promise.all(arg as Promise<unknown>[]),
  );
  const prisma = { ...tx, $transaction };
  return {
    repository: new OrdersRepository(prisma as unknown as PrismaService),
    ...tx,
    $transaction,
  };
}

/** The SQL text of a tagged-template `$queryRaw` call, with its bound values. */
function rawCall(mock: jest.Mock, index = 0): { sql: string; values: unknown[] } {
  const [strings, ...values] = mock.mock.calls.at(index) as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join('?'), values };
}

describe('OrdersRepository (unit)', () => {
  describe('checkout transaction', () => {
    it('runs in one interactive transaction with a timeout', async () => {
      const { repository, $transaction } = setup();
      await expect(repository.runCheckout(() => Promise.resolve('done'))).resolves.toBe('done');
      expect($transaction).toHaveBeenCalledWith(expect.any(Function), {
        timeout: 15_000,
        maxWait: 5_000,
      });
    });

    it("takes a transaction-scoped advisory lock on the shopper's checkouts", async () => {
      const { repository, $queryRaw } = setup();
      await repository.runCheckout((tx) => tx.lockShopper('u1'));
      const { sql, values } = rawCall($queryRaw);
      expect(sql).toContain('pg_advisory_xact_lock(hashtextextended(?, 0))');
      expect(values).toEqual(['checkout:u1']);
    });

    it('finds an order by the shopper and key', async () => {
      const { repository, order } = setup();
      await repository.runCheckout((tx) => tx.findByIdempotencyKey('u1', 'k1'));
      expect(order.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_idempotencyKey: { userId: 'u1', idempotencyKey: 'k1' } },
        }),
      );
    });

    it("reads the shopper's cart lines with whether each product is still for sale", async () => {
      const { repository, cart } = setup();
      await expect(repository.runCheckout((tx) => tx.cart('u1'))).resolves.toBeNull();

      cart.findUnique.mockResolvedValue({
        id: 'c1',
        items: [{ productId: 'pa', quantity: 2, product: { active: false } }],
      });
      await expect(repository.runCheckout((tx) => tx.cart('u1'))).resolves.toEqual({
        id: 'c1',
        lines: [{ productId: 'pa', quantity: 2, active: false }],
      });
      expect(cart.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1' } }),
      );
    });

    it('takes stock with one conditional update and returns the snapshot, or null', async () => {
      const { repository, $queryRaw } = setup();
      await expect(repository.runCheckout((tx) => tx.reserveStock('pa', 2))).resolves.toBeNull();

      const { sql, values } = rawCall($queryRaw);
      expect(sql).toMatch(/UPDATE "Product"\s+SET "stock" = "stock" - \?/);
      expect(sql).toContain('WHERE "id" = ? AND "active" AND "stock" >= ?');
      expect(sql).toContain('RETURNING "id", "nameAr", "nameEn", "priceEgp", "imageUrl"');
      expect(values).toEqual([2, 'pa', 2]);

      const snapshot = { id: 'pa', nameAr: 'م', nameEn: 'M', priceEgp: 450, imageUrl: '/a.jpg' };
      $queryRaw.mockResolvedValue([snapshot]);
      await expect(repository.runCheckout((tx) => tx.reserveStock('pa', 2))).resolves.toEqual(
        snapshot,
      );
    });

    it('creates a paid new order with its lines, and empties the cart', async () => {
      const { repository, order, cartItem } = setup();
      const item = {
        productId: 'pa',
        nameAr: 'م',
        nameEn: 'M',
        imageUrl: '/a.jpg',
        priceEgp: 450,
        quantity: 2,
      };
      await repository.runCheckout(async (tx) => {
        await tx.createOrder({
          userId: 'u1',
          idempotencyKey: 'k1',
          requestHash: 'h',
          subtotalEgp: 900,
          shippingEgp: 50,
          totalEgp: 950,
          fullName: 'N',
          phone: '01001234567',
          city: 'Cairo',
          address: 'A',
          paymentRef: 'fake_ch_1',
          cardBrand: 'visa',
          cardLast4: '4242',
          items: [item],
        });
        await tx.clearCart('c1');
      });

      expect(order.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'u1',
            status: 'NEW',
            paymentStatus: 'PAID',
            cardLast4: '4242',
            items: { create: [item] },
          }) as unknown,
        }),
      );
      expect(cartItem.deleteMany).toHaveBeenCalledWith({ where: { cartId: 'c1' } });
    });
  });

  it("pages a shopper's orders newest first and counts them", async () => {
    const { repository, order } = setup();
    order.count.mockResolvedValue(12);

    await expect(repository.listForUser('u1', 2, 10)).resolves.toEqual({ items: [], total: 12 });
    expect(order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u1' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: 10,
        take: 10,
      }),
    );
    expect(order.count).toHaveBeenCalledWith({ where: { userId: 'u1' } });
  });

  it('finds an order only together with its owner', async () => {
    const { repository, order } = setup();
    await repository.findForUser('u1', 'o1');
    expect(order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'o1', userId: 'u1' } }),
    );
  });

  it('finds any order by id for admins, with its lines', async () => {
    const { repository, order } = setup();
    await repository.findById('o1');
    const [args] = order.findUnique.mock.calls[0] as [
      { where: unknown; select: Record<string, unknown> },
    ];
    expect(args.where).toEqual({ id: 'o1' });
    expect(args.select).toMatchObject({ address: true, phone: true });
    expect(args.select.items).toBeDefined();
  });

  it('lists every order, or those of one status', async () => {
    const { repository, order } = setup();
    await repository.listAll(undefined, 1, 20);
    expect(order.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: {}, skip: 0, take: 20 }),
    );
    await repository.listAll('SHIPPED', 3, 20);
    expect(order.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { status: 'SHIPPED' }, skip: 40 }),
    );
  });

  it("reads an order's status", async () => {
    const { repository, order } = setup();
    await expect(repository.findStatus('o1')).resolves.toBeNull();
    order.findUnique.mockResolvedValue({ status: 'NEW' });
    await expect(repository.findStatus('o1')).resolves.toBe('NEW');
  });

  describe('moveStatus', () => {
    it('moves only an order still in the expected status', async () => {
      const { repository, order, product } = setup();

      await expect(repository.moveStatus('o1', 'NEW', 'SHIPPED', false)).resolves.toEqual({
        id: 'o1',
        status: 'CANCELLED',
      });
      expect(order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', status: 'NEW' },
        data: { status: 'SHIPPED' },
      });
      expect(product.update).not.toHaveBeenCalled();
    });

    it('puts every line back in stock when restocking', async () => {
      const { repository, product } = setup();

      await repository.moveStatus('o1', 'NEW', 'CANCELLED', true);

      expect(product.update.mock.calls).toEqual([
        [{ where: { id: 'pa' }, data: { stock: { increment: 2 } } }],
        [{ where: { id: 'pb' }, data: { stock: { increment: 1 } } }],
      ]);
    });

    it('returns null and changes nothing when the status moved meanwhile', async () => {
      const { repository, order, product } = setup();
      order.updateMany.mockResolvedValue({ count: 0 });

      await expect(repository.moveStatus('o1', 'NEW', 'CANCELLED', true)).resolves.toBeNull();
      expect(product.update).not.toHaveBeenCalled();
      expect(order.findUniqueOrThrow).not.toHaveBeenCalled();
    });
  });
});
