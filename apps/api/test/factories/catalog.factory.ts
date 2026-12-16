import { buildSearchText } from '../../src/common/text/normalize';
import {
  type Category,
  type Prisma,
  type PrismaClient,
  type Product,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

export const EMBEDDING_DIMENSIONS = 768;

export function createCategory(
  prisma: PrismaClient,
  overrides: Partial<Prisma.CategoryUncheckedCreateInput> = {},
): Promise<Category> {
  const n = nextSequence();
  return prisma.category.create({
    data: {
      key: `category-${n}`,
      nameAr: `قسم ${n}`,
      nameEn: `Category ${n}`,
      sortOrder: n,
      ...overrides,
    },
  });
}

/**
 * A deterministic unit vector for tests: the same `seed` gives the same vector, so cosine
 * search order is predictable without calling an embedding model.
 */
export function fakeEmbedding(seed: number): number[] {
  const raw = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => Math.sin(seed * 31 + i));
  const norm = Math.hypot(...raw);
  return raw.map((value) => value / norm);
}

export interface CreateProductOptions {
  /** Stores this vector (768 numbers) and marks the product INDEXED. */
  embedding?: readonly number[];
}

/** An active, in-stock product in `categoryId`, with searchText built like the real catalog. */
export async function createProduct(
  prisma: PrismaClient,
  categoryId: string,
  overrides: Partial<Prisma.ProductUncheckedCreateInput> = {},
  options: CreateProductOptions = {},
): Promise<Product> {
  const n = nextSequence();
  const names = {
    nameAr: overrides.nameAr ?? `منتج ${n}`,
    nameEn: overrides.nameEn ?? `Product ${n}`,
    descriptionAr: overrides.descriptionAr ?? `وصف المنتج ${n}`,
    descriptionEn: overrides.descriptionEn ?? `Description of product ${n}`,
  };
  const product = await prisma.product.create({
    data: {
      slug: `product-${n}`,
      ...names,
      categoryId,
      priceEgp: 100 * n,
      stock: 10,
      imageUrl: `/seed/test-${n}.jpg`,
      searchText: buildSearchText(names),
      ...overrides,
    },
  });
  if (!options.embedding) {
    return product;
  }
  if (options.embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`An embedding needs ${EMBEDDING_DIMENSIONS} numbers`);
  }
  const vector = `[${options.embedding.join(',')}]`;
  await prisma.$executeRaw`
    UPDATE "Product"
    SET "embedding" = ${vector}::vector, "embeddingStatus" = 'INDEXED', "embeddedAt" = now()
    WHERE "id" = ${product.id}`;
  return prisma.product.findUniqueOrThrow({ where: { id: product.id } });
}
