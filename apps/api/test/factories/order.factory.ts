import { createHash } from 'node:crypto';

import {
  type Order,
  type OrderItem,
  type Prisma,
  type PrismaClient,
  type Product,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

export interface OrderLine {
  product: Pick<Product, 'id' | 'nameAr' | 'nameEn' | 'priceEgp' | 'imageUrl'>;
  quantity: number;
}

/**
 * An order for `userId` with the given lines, priced from the products (snapshot), with
 * consistent totals and a unique idempotency key. The number comes from the database sequence.
 */
export function createOrder(
  prisma: PrismaClient,
  userId: string,
  lines: readonly OrderLine[],
  overrides: Partial<Prisma.OrderUncheckedCreateInput> = {},
): Promise<Order & { items: OrderItem[] }> {
  const n = nextSequence();
  const subtotalEgp = lines.reduce((sum, line) => sum + line.product.priceEgp * line.quantity, 0);
  const shippingEgp = overrides.shippingEgp ?? 0;
  return prisma.order.create({
    data: {
      userId,
      subtotalEgp,
      shippingEgp,
      totalEgp: subtotalEgp + shippingEgp,
      fullName: `Test Buyer ${n}`,
      phone: '+20100000000',
      city: 'Cairo',
      address: `${n} Test Street`,
      idempotencyKey: `test-order-${n}`,
      requestHash: createHash('sha256').update(`test-order-${n}`).digest('hex'),
      ...overrides,
      items: {
        create: lines.map(({ product, quantity }) => ({
          productId: product.id,
          nameAr: product.nameAr,
          nameEn: product.nameEn,
          priceEgp: product.priceEgp,
          imageUrl: product.imageUrl,
          quantity,
        })),
      },
    },
    include: { items: true },
  });
}
