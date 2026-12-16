import {
  addCartItem,
  createAdmin,
  createAuthIdentity,
  createCart,
  createCategory,
  createOrder,
  createProduct,
  createRefreshToken,
  createUser,
  EMBEDDING_DIMENSIONS,
  fakeEmbedding,
} from '.';
import { useTestDatabase } from '../db';

describe('test factories (integration)', () => {
  const db = useTestDatabase();

  it('create valid, related rows for every factory', async () => {
    const customer = await createUser(db.prisma);
    const admin = await createAdmin(db.prisma);
    const identity = await createAuthIdentity(db.prisma, customer.id);
    const token = await createRefreshToken(db.prisma, customer.id);
    const category = await createCategory(db.prisma);
    const product = await createProduct(db.prisma, category.id);
    const cart = await createCart(db.prisma, { userId: customer.id });
    const item = await addCartItem(db.prisma, cart.id, product.id, 2);
    const order = await createOrder(db.prisma, customer.id, [{ product, quantity: 3 }], {
      shippingEgp: 50,
    });

    expect(customer).toMatchObject({ role: 'CUSTOMER' });
    expect(customer.email).toMatch(/^user-\d+@test\.example$/);
    expect(admin.role).toBe('ADMIN');
    expect(identity).toMatchObject({ userId: customer.id, provider: 'GOOGLE' });
    expect(token.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(token.revokedAt).toBeNull();
    expect(product).toMatchObject({ categoryId: category.id, active: true, stock: 10 });
    expect(product.searchText).toContain('product');
    expect(product.embeddingStatus).toBe('PENDING');
    expect(cart.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(item).toMatchObject({ cartId: cart.id, productId: product.id, quantity: 2 });
    expect(order).toMatchObject({
      status: 'NEW',
      subtotalEgp: product.priceEgp * 3,
      shippingEgp: 50,
      totalEgp: product.priceEgp * 3 + 50,
    });
    expect(order.items[0]).toMatchObject({ nameEn: product.nameEn, priceEgp: product.priceEgp });
  });

  it('store a fake embedding and find the nearest product by cosine distance', async () => {
    const category = await createCategory(db.prisma);
    const near = await createProduct(db.prisma, category.id, {}, { embedding: fakeEmbedding(1) });
    await createProduct(db.prisma, category.id, {}, { embedding: fakeEmbedding(2) });

    const query = `[${fakeEmbedding(1).join(',')}]`;
    const rows = await db.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" ORDER BY "embedding" <=> ${query}::vector LIMIT 1`;

    expect(near.embeddingStatus).toBe('INDEXED');
    expect(near.embeddedAt).toBeInstanceOf(Date);
    expect(rows[0]?.id).toBe(near.id);
  });

  it('reject an embedding of the wrong size', async () => {
    const category = await createCategory(db.prisma);

    await expect(
      createProduct(db.prisma, category.id, {}, { embedding: [1, 2, 3] }),
    ).rejects.toThrow(`An embedding needs ${EMBEDDING_DIMENSIONS} numbers`);
  });

  it('make a fake embedding a deterministic unit vector', () => {
    const vector = fakeEmbedding(7);

    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(Math.hypot(...vector)).toBeCloseTo(1, 10);
    expect(fakeEmbedding(7)).toEqual(vector);
  });
});
