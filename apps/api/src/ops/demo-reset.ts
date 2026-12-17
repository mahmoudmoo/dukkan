import { type DemoResetResult } from '@dukkan/shared';

import {
  DEMO_CATEGORIES,
  DEMO_ORDERS,
  DEMO_PRODUCTS,
  DEMO_SHOPPER,
} from '../../prisma/seed/catalog-data';
import { createDemoOrder, productData } from '../../prisma/seed/seed-demo';
import { slugify } from '../common/text/normalize';

import type { Product, PrismaClient } from '../generated/prisma/client';

/** The reset's counts plus the products whose search text changed and must be embedded again. */
export interface DemoResetOutcome extends DemoResetResult {
  reindexProductIds: string[];
}

/** Fields of a product the reset puts back; any of them differing counts as "restored". */
const RESTORED_FIELDS = [
  'nameAr',
  'nameEn',
  'descriptionAr',
  'descriptionEn',
  'categoryId',
  'priceEgp',
  'compareAtPriceEgp',
  'stock',
  'imageUrl',
  'active',
  'searchText',
] as const;

/** Fields the embedding is built from: when one changed, the product is indexed again. */
const EMBEDDED_FIELDS = new Set<string>([
  'nameAr',
  'nameEn',
  'descriptionAr',
  'descriptionEn',
  'categoryId',
  'searchText',
]);

const SAMPLE_KEYS = DEMO_ORDERS.map((order) => order.idempotencyKey);

/**
 * Puts the public demo back as seeded: the 13 seeded products get their price, stock, photo,
 * text and visibility back (a deleted one is re-created); every order except the demo shopper's
 * two samples is deleted, and the samples are written again with their seeded status and dates.
 * Users, carts and products the admin added are kept. Runs in one transaction, so a failure
 * leaves the store as it was. Shared by `POST /admin/reset-demo` and `pnpm demo:reset`.
 */
export async function resetDemo(prisma: PrismaClient, now: Date): Promise<DemoResetOutcome> {
  return prisma.$transaction(async (tx) => {
    const categoryIds = new Map<string, string>();
    for (const category of DEMO_CATEGORIES) {
      const row = await tx.category.upsert({
        where: { key: category.key },
        create: category,
        update: {},
      });
      categoryIds.set(category.key, row.id);
    }

    let productsRestored = 0;
    const reindexProductIds: string[] = [];
    const products = new Map<number, Product>();
    for (const demo of DEMO_PRODUCTS) {
      const slug = slugify(demo.nameEn);
      const categoryId = categoryIds.get(demo.categoryKey);
      if (categoryId === undefined) {
        throw new Error(`Demo product ${slug} has an unknown category`);
      }
      const seeded = productData(demo, slug, categoryId);
      const current = await tx.product.findUnique({ where: { slug } });
      if (!current) {
        const created = await tx.product.create({ data: seeded });
        products.set(demo.n, created);
        productsRestored += 1;
        reindexProductIds.push(created.id);
        continue;
      }
      const restored = { ...seeded, active: true };
      const changed = RESTORED_FIELDS.filter(
        // eslint-disable-next-line security/detect-object-injection -- closed list of fields
        (field) => current[field] !== restored[field],
      );
      if (changed.length === 0) {
        products.set(demo.n, current);
        continue;
      }
      const textChanged = changed.some((field) => EMBEDDED_FIELDS.has(field));
      const { embeddingStatus, ...values } = restored;
      const updated = await tx.product.update({
        where: { id: current.id },
        data: textChanged ? { ...values, embeddingStatus } : values,
      });
      products.set(demo.n, updated);
      productsRestored += 1;
      if (textChanged) {
        reindexProductIds.push(updated.id);
      }
    }

    const shopper = await tx.user.findUnique({
      where: { email: DEMO_SHOPPER.email },
      select: { id: true },
    });
    const isSample = shopper
      ? { userId: shopper.id, idempotencyKey: { in: SAMPLE_KEYS } }
      : undefined;
    const { count: ordersDeleted } = await tx.order.deleteMany({
      where: isSample ? { NOT: isSample } : {},
    });

    let sampleOrdersSeeded = 0;
    if (shopper && isSample) {
      await tx.order.deleteMany({ where: isSample });
      for (const order of DEMO_ORDERS) {
        await createDemoOrder(tx, shopper.id, order, products, now);
        sampleOrdersSeeded += 1;
      }
    }

    return { productsRestored, ordersDeleted, sampleOrdersSeeded, reindexProductIds };
  });
}
