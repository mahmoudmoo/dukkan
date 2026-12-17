import { createHash } from 'node:crypto';

import { PasswordHasher } from '../../src/auth/password-hasher';
import { buildSearchText, slugify } from '../../src/common/text/normalize';
import {
  DEMO_ADMIN,
  DEMO_CATEGORIES,
  DEMO_DELIVERY,
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_SHOPPER,
  type DemoOrder,
  type DemoProduct,
  FREE_SHIPPING_FROM_EGP,
  SHIPPING_FEE_EGP,
} from './catalog-data';

import type { Product, PrismaClient, Role } from '../../src/generated/prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedDemoOptions {
  prisma: PrismaClient;
  /** From `SEED_ADMIN_PASSWORD` / `SEED_SHOPPER_PASSWORD`; never hard-coded. */
  adminPassword: string;
  shopperPassword: string;
  /** Reference time for the past orders' dates; injectable for tests. */
  now?: Date;
}

/** How many rows of each kind this run added (0 everywhere on a re-run). */
export interface SeedDemoResult {
  categories: number;
  products: number;
  users: number;
  orders: number;
}

/** Image path served by the web app (apps/web/public/seed/). Blob storage arrives in DUK-8. */
export function demoImageUrl(n: number): string {
  return `/seed/p${n}.jpg`;
}

export function shippingFor(subtotalEgp: number): number {
  return subtotalEgp >= FREE_SHIPPING_FROM_EGP ? 0 : SHIPPING_FEE_EGP;
}

/**
 * Seeds the demo store. Idempotent: every row is looked up by its natural key (category key,
 * product slug, user email, the shopper's order idempotency key) and only created when missing,
 * so a re-run adds nothing and never overwrites edits made in the admin.
 */
export async function seedDemo(options: SeedDemoOptions): Promise<SeedDemoResult> {
  const { prisma } = options;
  const now = options.now ?? new Date();
  const result: SeedDemoResult = { categories: 0, products: 0, users: 0, orders: 0 };

  const categoryIds = new Map<string, string>();
  for (const category of DEMO_CATEGORIES) {
    const existing = await prisma.category.findUnique({ where: { key: category.key } });
    const row = existing ?? (await prisma.category.create({ data: category }));
    result.categories += existing ? 0 : 1;
    categoryIds.set(category.key, row.id);
  }

  const products = new Map<number, Product>();
  for (const product of DEMO_PRODUCTS) {
    const slug = slugify(product.nameEn);
    const existing = await prisma.product.findUnique({ where: { slug } });
    const row =
      existing ??
      (await prisma.product.create({
        data: productData(product, slug, requireId(categoryIds, product.categoryKey)),
      }));
    result.products += existing ? 0 : 1;
    products.set(product.n, row);
  }

  const hasher = new PasswordHasher();
  const users: { email: string; name: string; role: Role; password: string }[] = [
    { ...DEMO_ADMIN, role: 'ADMIN', password: options.adminPassword },
    { ...DEMO_SHOPPER, role: 'CUSTOMER', password: options.shopperPassword },
  ];
  let shopperId = '';
  for (const user of users) {
    const existing = await prisma.user.findUnique({ where: { email: user.email } });
    const row =
      existing ??
      (await prisma.user.create({
        data: {
          email: user.email,
          name: user.name,
          role: user.role,
          passwordHash: await hasher.hash(user.password),
        },
      }));
    result.users += existing ? 0 : 1;
    if (user.email === DEMO_SHOPPER.email) {
      shopperId = row.id;
    }
  }

  for (const order of DEMO_ORDERS) {
    const existing = await prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId: shopperId, idempotencyKey: order.idempotencyKey } },
    });
    if (!existing) {
      await createDemoOrder(prisma, shopperId, order, products, now);
      result.orders += 1;
    }
  }

  return result;
}

/** A seeded product's row as the seed writes it (the demo reset restores the same values). */
export function productData(product: DemoProduct, slug: string, categoryId: string) {
  return {
    slug,
    nameAr: product.nameAr,
    nameEn: product.nameEn,
    descriptionAr: product.descriptionAr,
    descriptionEn: product.descriptionEn,
    categoryId,
    priceEgp: product.priceEgp,
    compareAtPriceEgp: product.compareAtPriceEgp ?? null,
    stock: product.stock,
    imageUrl: demoImageUrl(product.n),
    // Embeddings stay PENDING until the indexer (DUK-14) fills them.
    embeddingStatus: 'PENDING' as const,
    searchText: buildSearchText(product),
  };
}

/** Writes one of the demo shopper's sample orders, dated `daysAgo` before `now`. */
export async function createDemoOrder(
  prisma: Pick<PrismaClient, 'order'>,
  userId: string,
  order: DemoOrder,
  products: ReadonlyMap<number, Product>,
  now: Date,
): Promise<void> {
  const lines = order.items.map(({ n, quantity }) => {
    const product = requireId(products, n);
    return {
      productId: product.id,
      nameAr: product.nameAr,
      nameEn: product.nameEn,
      priceEgp: product.priceEgp,
      imageUrl: product.imageUrl,
      quantity,
    };
  });
  const subtotalEgp = lines.reduce((sum, line) => sum + line.priceEgp * line.quantity, 0);
  const shippingEgp = shippingFor(subtotalEgp);
  const createdAt = new Date(now.getTime() - order.daysAgo * DAY_MS);
  const requestHash = createHash('sha256')
    .update(JSON.stringify({ items: order.items, delivery: DEMO_DELIVERY }))
    .digest('hex');

  await prisma.order.create({
    data: {
      userId,
      status: order.status,
      subtotalEgp,
      shippingEgp,
      totalEgp: subtotalEgp + shippingEgp,
      ...DEMO_DELIVERY,
      paymentStatus: 'PAID',
      paymentRef: `seed-${order.idempotencyKey}`,
      idempotencyKey: order.idempotencyKey,
      requestHash,
      createdAt,
      updatedAt: createdAt,
      items: { create: lines },
    },
  });
}

function requireId<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`Demo data refers to a missing entry: ${String(key)}`);
  }
  return value;
}
