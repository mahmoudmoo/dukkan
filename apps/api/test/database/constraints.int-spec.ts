import { useTestDatabase } from '../db';
import {
  addCartItem,
  createCart,
  createCategory,
  createOrder,
  createProduct,
  createUser,
} from '../factories';

describe('database constraints (integration)', () => {
  const db = useTestDatabase();

  it('reject a product with negative stock', async () => {
    const category = await createCategory(db.prisma);

    await expect(createProduct(db.prisma, category.id, { stock: -1 })).rejects.toThrow(
      /Product_stock_check|check constraint/i,
    );
  });

  it('reject a stock update that would go below zero', async () => {
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id, { stock: 1 });

    await expect(
      db.prisma.product.update({ where: { id: product.id }, data: { stock: { decrement: 2 } } }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('reject a sale price that is not above the price', async () => {
    const category = await createCategory(db.prisma);

    await expect(
      createProduct(db.prisma, category.id, { priceEgp: 500, compareAtPriceEgp: 500 }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('allow one row per product in a cart', async () => {
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);
    const cart = await createCart(db.prisma);
    await addCartItem(db.prisma, cart.id, product.id);

    await expect(addCartItem(db.prisma, cart.id, product.id)).rejects.toThrow(/Unique constraint/i);
  });

  it('reject a cart item with quantity zero', async () => {
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);
    const cart = await createCart(db.prisma);

    await expect(addCartItem(db.prisma, cart.id, product.id, 0)).rejects.toThrow(
      /check constraint/i,
    );
  });

  it('number orders DK-1001, DK-1002, … from the sequence', async () => {
    const user = await createUser(db.prisma);
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);

    const first = await createOrder(db.prisma, user.id, [{ product, quantity: 1 }]);
    const second = await createOrder(db.prisma, user.id, [{ product, quantity: 2 }]);

    expect(first.number).toBe('DK-1001');
    expect(second.number).toBe('DK-1002');
  });

  it('reject an order whose total is not subtotal plus shipping', async () => {
    const user = await createUser(db.prisma);
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);

    await expect(
      createOrder(db.prisma, user.id, [{ product, quantity: 1 }], { totalEgp: 1 }),
    ).rejects.toThrow(/check constraint/i);
  });

  it('store only the last four digits of a card', async () => {
    const user = await createUser(db.prisma);
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);

    await expect(
      createOrder(db.prisma, user.id, [{ product, quantity: 1 }], { cardLast4: '4242' }),
    ).resolves.toMatchObject({ cardLast4: '4242' });
    for (const cardLast4 of ['4242424242424242', '42a2', '424']) {
      await expect(
        createOrder(db.prisma, user.id, [{ product, quantity: 1 }], { cardLast4 }),
      ).rejects.toThrow(/check constraint/i);
    }
  });

  it('reuse of an idempotency key by the same user is rejected', async () => {
    const user = await createUser(db.prisma);
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);
    await createOrder(db.prisma, user.id, [{ product, quantity: 1 }], { idempotencyKey: 'k-1' });

    await expect(
      createOrder(db.prisma, user.id, [{ product, quantity: 1 }], { idempotencyKey: 'k-1' }),
    ).rejects.toThrow(/Unique constraint/i);
  });

  it('store emails lower-cased only', async () => {
    await expect(createUser(db.prisma, { email: 'Mixed@Test.Example' })).rejects.toThrow(
      /check constraint/i,
    );
  });
});
