import { CartRepository } from './cart.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const cart = {
    findFirst: jest.fn().mockResolvedValue(null),
    findUnique: jest.fn().mockResolvedValue(null),
    upsert: jest.fn().mockResolvedValue({ id: 'user-cart' }),
    create: jest.fn().mockResolvedValue({ id: 'g1' }),
    update: jest.fn().mockResolvedValue({ id: 'c1' }),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const cartItem = {
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    upsert: jest.fn().mockResolvedValue({}),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const product = { findUnique: jest.fn().mockResolvedValue(null) };
  const $transaction = jest.fn((queries: Promise<unknown>[]) => Promise.all(queries));
  const prisma = { cart, cartItem, product, $transaction };
  return {
    repository: new CartRepository(prisma as unknown as PrismaService),
    cart,
    cartItem,
    product,
    $transaction,
  };
}

describe('CartRepository (unit)', () => {
  it('finds only guest carts that changed recently', async () => {
    const { repository, cart } = setup();
    const since = new Date(0);
    await expect(repository.findGuestCartId('g1', since)).resolves.toBeNull();
    expect(cart.findFirst).toHaveBeenCalledWith({
      where: { id: 'g1', userId: null, updatedAt: { gte: since } },
      select: { id: true },
    });

    cart.findFirst.mockResolvedValue({ id: 'g1' });
    await expect(repository.findGuestCartId('g1', since)).resolves.toBe('g1');
  });

  it("finds and creates the account's cart", async () => {
    const { repository, cart } = setup();
    await expect(repository.findUserCartId('u1')).resolves.toBeNull();
    cart.findUnique.mockResolvedValue({ id: 'user-cart' });
    await expect(repository.findUserCartId('u1')).resolves.toBe('user-cart');

    await expect(repository.ensureUserCart('u1', 'new')).resolves.toBe('user-cart');
    expect(cart.upsert).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      create: { id: 'new', userId: 'u1' },
      update: {},
      select: { id: true },
    });

    await repository.createGuestCart('g1');
    expect(cart.create).toHaveBeenCalledWith({ data: { id: 'g1' } });
  });

  it('flattens lines with their product, in the order they were added', async () => {
    const { repository, cartItem } = setup();
    cartItem.findMany.mockResolvedValue([
      {
        quantity: 2,
        product: {
          id: 'p1',
          slug: 'mat',
          nameAr: 'مات',
          nameEn: 'Mat',
          imageUrl: '/m.jpg',
          priceEgp: 100,
          compareAtPriceEgp: null,
          stock: 4,
          active: true,
        },
      },
    ]);

    await expect(repository.lines('c1')).resolves.toEqual([
      {
        productId: 'p1',
        slug: 'mat',
        nameAr: 'مات',
        nameEn: 'Mat',
        imageUrl: '/m.jpg',
        priceEgp: 100,
        compareAtPriceEgp: null,
        stock: 4,
        active: true,
        quantity: 2,
      },
    ]);
    expect(cartItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { cartId: 'c1' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
  });

  it('reads products and line quantities', async () => {
    const { repository, product, cartItem } = setup();
    await expect(repository.findProduct('p1')).resolves.toBeNull();
    expect(product.findUnique).toHaveBeenCalledWith({
      where: { id: 'p1' },
      select: { id: true, active: true, stock: true },
    });

    await expect(repository.findLineQuantity('c1', 'p1')).resolves.toBeNull();
    cartItem.findUnique.mockResolvedValue({ quantity: 3 });
    await expect(repository.findLineQuantity('c1', 'p1')).resolves.toBe(3);

    cartItem.count.mockResolvedValue(7);
    await expect(repository.countLines('c1')).resolves.toBe(7);
  });

  it('writes a line and marks the cart active in one transaction', async () => {
    const { repository, cartItem, cart, $transaction } = setup();

    await repository.setLine('c1', 'p1', 4);

    expect($transaction).toHaveBeenCalledTimes(1);
    expect(cartItem.upsert).toHaveBeenCalledWith({
      where: { cartId_productId: { cartId: 'c1', productId: 'p1' } },
      create: { cartId: 'c1', productId: 'p1', quantity: 4 },
      update: { quantity: 4 },
    });
    const [touch] = cart.update.mock.calls[0] as [{ data: { updatedAt: unknown } }];
    expect(touch).toMatchObject({ where: { id: 'c1' }, select: { id: true } });
    expect(touch.data.updatedAt).toBeInstanceOf(Date);
  });

  it('deletes a line or every line, touching the cart', async () => {
    const { repository, cartItem, cart } = setup();

    await repository.deleteLine('c1', 'p1');
    await repository.clear('c1');

    expect(cartItem.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { cartId: 'c1', productId: 'p1' },
    });
    expect(cartItem.deleteMany).toHaveBeenNthCalledWith(2, { where: { cartId: 'c1' } });
    expect(cart.update).toHaveBeenCalledTimes(2);
  });

  it('merges into the account cart and deletes only a guest cart', async () => {
    const { repository, cartItem, cart, $transaction } = setup();

    await repository.mergeInto('g1', 'user-cart', [
      { productId: 'a', quantity: 2 },
      { productId: 'b', quantity: 1 },
    ]);

    expect($transaction).toHaveBeenCalledTimes(1);
    expect(cartItem.upsert).toHaveBeenCalledTimes(2);
    expect(cartItem.upsert).toHaveBeenCalledWith({
      where: { cartId_productId: { cartId: 'user-cart', productId: 'a' } },
      create: { cartId: 'user-cart', productId: 'a', quantity: 2 },
      update: { quantity: 2 },
    });
    expect(cart.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'user-cart' } }),
    );
    expect(cart.deleteMany).toHaveBeenCalledWith({ where: { id: 'g1', userId: null } });

    await repository.deleteGuestCart('g2');
    expect(cart.deleteMany).toHaveBeenLastCalledWith({ where: { id: 'g2', userId: null } });
  });
});
