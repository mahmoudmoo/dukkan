import { Injectable } from '@nestjs/common';

import type { EmbeddingStatus, ProductSort } from '@dukkan/shared';

import { isUniqueViolation } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

/** A category with the number of active products in it. */
export interface CategoryRecord {
  key: string;
  nameAr: string;
  nameEn: string;
  productCount: number;
}

/** The columns a product card needs. */
export interface ProductSummaryRecord {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  categoryKey: string;
  priceEgp: number;
  compareAtPriceEgp: number | null;
  imageUrl: string;
  stock: number;
}

/** A product page: the card plus descriptions and the category's names. */
export interface ProductDetailRecord extends ProductSummaryRecord {
  descriptionAr: string;
  descriptionEn: string;
  categoryNameAr: string;
  categoryNameEn: string;
}

/** Everything the admin dashboard shows and edits. */
export interface AdminProductRecord {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  categoryId: string;
  categoryKey: string;
  priceEgp: number;
  compareAtPriceEgp: number | null;
  stock: number;
  imageUrl: string;
  active: boolean;
  embeddingStatus: EmbeddingStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ActiveProductFilter {
  categoryKey?: string | undefined;
  maxPriceEgp?: number | undefined;
}

export interface Page {
  /** Rows to skip. */
  offset: number;
  limit: number;
}

/** Columns written on create; the server derives slug, searchText and embeddingStatus. */
export interface ProductWrite {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  categoryId: string;
  priceEgp: number;
  compareAtPriceEgp: number | null;
  stock: number;
  imageUrl: string;
  active: boolean;
  searchText: string;
}

/** Thrown by `createProduct` when the slug was taken between choosing it and inserting. */
export class SlugTakenError extends Error {
  constructor() {
    super('Product slug already taken');
    this.name = 'SlugTakenError';
  }
}

/**
 * ORDER BY clauses of the public listing, keyed by the validated `sort` value. Only these
 * constant fragments are ever spliced into the SQL, never request text (SQL injection).
 * Every order ends with the id so pages never repeat or skip a product on ties.
 *
 * `featured`: in-stock products first, discounted ones before full-price ones, newest first.
 */
const ORDER_BY = new Map<ProductSort, Prisma.Sql>([
  [
    'featured',
    Prisma.sql`(p."stock" > 0) DESC, (p."compareAtPriceEgp" IS NOT NULL) DESC, p."createdAt" DESC, p."id" ASC`,
  ],
  ['price_asc', Prisma.sql`p."priceEgp" ASC, p."id" ASC`],
  ['price_desc', Prisma.sql`p."priceEgp" DESC, p."id" ASC`],
  ['newest', Prisma.sql`p."createdAt" DESC, p."id" ASC`],
]);

/**
 * The columns of a product card, for raw queries over `"Product" p JOIN "Category" c` (the
 * listing and both legs of search select exactly these, so a card looks the same everywhere).
 */
export const PRODUCT_SUMMARY_COLUMNS = Prisma.sql`p."id", p."slug", p."nameAr", p."nameEn",
  c."key" AS "categoryKey", p."priceEgp", p."compareAtPriceEgp", p."imageUrl", p."stock"`;

/**
 * WHERE conditions for products the storefront may show, over `"Product" p JOIN "Category" c`.
 * Inactive products are filtered here, in SQL, so no caller can forget it and leak a hidden
 * product. Filter values are bound parameters, never spliced text.
 */
export function activeProductConditions(filter: ActiveProductFilter): Prisma.Sql {
  const conditions = [Prisma.sql`p."active" = true`];
  if (filter.categoryKey !== undefined) {
    conditions.push(Prisma.sql`c."key" = ${filter.categoryKey}`);
  }
  if (filter.maxPriceEgp !== undefined) {
    conditions.push(Prisma.sql`p."priceEgp" <= ${filter.maxPriceEgp}`);
  }
  return Prisma.join(conditions, ' AND ');
}

const ADMIN_PRODUCT_SELECT = {
  id: true,
  slug: true,
  nameAr: true,
  nameEn: true,
  descriptionAr: true,
  descriptionEn: true,
  categoryId: true,
  priceEgp: true,
  compareAtPriceEgp: true,
  stock: true,
  imageUrl: true,
  active: true,
  embeddingStatus: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { key: true } },
} satisfies Prisma.ProductSelect;

type AdminProductRow = Prisma.ProductGetPayload<{ select: typeof ADMIN_PRODUCT_SELECT }>;

function toAdminRecord({ category, ...product }: AdminProductRow): AdminProductRecord {
  return { ...product, categoryKey: category.key };
}

/** Database access for categories and products (the only catalog layer that touches Prisma). */
@Injectable()
export class CatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Every category in display order, with how many active products it holds. */
  async listCategories(): Promise<CategoryRecord[]> {
    const categories = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }],
      select: {
        key: true,
        nameAr: true,
        nameEn: true,
        _count: { select: { products: { where: { active: true } } } },
      },
    });
    return categories.map(({ _count, ...category }) => ({
      ...category,
      productCount: _count.products,
    }));
  }

  findCategoryIdByKey(key: string): Promise<{ id: string } | null> {
    return this.prisma.category.findUnique({ where: { key }, select: { id: true } });
  }

  /** One page of active products (see `activeProductConditions`). */
  listActiveProducts(
    filter: ActiveProductFilter,
    sort: ProductSort,
    page: Page,
  ): Promise<ProductSummaryRecord[]> {
    // The Map covers every ProductSort, so the fallback is unreachable; it keeps the type total.
    const orderBy = ORDER_BY.get(sort) ?? Prisma.sql`p."id" ASC`;
    return this.prisma.$queryRaw<ProductSummaryRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions(filter)}
      ORDER BY ${orderBy}
      LIMIT ${page.limit} OFFSET ${page.offset}`;
  }

  async countActiveProducts(filter: ActiveProductFilter): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS "total"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions(filter)}`;
    return row?.total ?? 0;
  }

  /** An active product by slug; `null` for unknown and inactive alike (no existence leak). */
  async findActiveProductBySlug(slug: string): Promise<ProductDetailRecord | null> {
    const product = await this.prisma.product.findFirst({
      where: { slug, active: true },
      select: {
        id: true,
        slug: true,
        nameAr: true,
        nameEn: true,
        descriptionAr: true,
        descriptionEn: true,
        priceEgp: true,
        compareAtPriceEgp: true,
        imageUrl: true,
        stock: true,
        category: { select: { key: true, nameAr: true, nameEn: true } },
      },
    });
    if (!product) {
      return null;
    }
    const { category, ...rest } = product;
    return {
      ...rest,
      categoryKey: category.key,
      categoryNameAr: category.nameAr,
      categoryNameEn: category.nameEn,
    };
  }

  /**
   * One page of every product, inactive ones included, most recently edited first. `search` is
   * already normalised (see `normalizeText`) and matched against `searchText` (both names and
   * descriptions); `slugSearch` is matched against the slug.
   */
  async listAllProducts(
    search: { text: string; slug: string } | undefined,
    page: Page,
  ): Promise<{ items: AdminProductRecord[]; total: number }> {
    const where: Prisma.ProductWhereInput = search
      ? {
          OR: [{ searchText: { contains: search.text } }, { slug: { contains: search.slug } }],
        }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: page.offset,
        take: page.limit,
        select: ADMIN_PRODUCT_SELECT,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { items: rows.map(toAdminRecord), total };
  }

  async findProductById(id: string): Promise<AdminProductRecord | null> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      select: ADMIN_PRODUCT_SELECT,
    });
    return row ? toAdminRecord(row) : null;
  }

  /** Slugs that start with `base`, to pick the next free `base-N`. */
  async slugsStartingWith(base: string): Promise<Set<string>> {
    const rows = await this.prisma.product.findMany({
      where: { slug: { startsWith: base } },
      select: { slug: true },
    });
    return new Set(rows.map((row) => row.slug));
  }

  /**
   * Inserts a product as `PENDING` for the search index.
   *
   * @throws SlugTakenError when another create took `slug` first. The unique constraint, not
   * the earlier lookup, is the source of truth: two admins saving the same name at once race.
   */
  async createProduct(slug: string, data: ProductWrite): Promise<AdminProductRecord> {
    try {
      const row = await this.prisma.product.create({
        data: { ...data, slug, embeddingStatus: 'PENDING' },
        select: ADMIN_PRODUCT_SELECT,
      });
      return toAdminRecord(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new SlugTakenError();
      }
      throw error;
    }
  }

  /**
   * Updates a product and marks its embedding `PENDING` again (its text may have changed).
   *
   * @returns `null` when no product has this id.
   */
  async updateProduct(id: string, data: Partial<ProductWrite>): Promise<AdminProductRecord | null> {
    try {
      const row = await this.prisma.product.update({
        where: { id },
        data: { ...data, embeddingStatus: 'PENDING' },
        select: ADMIN_PRODUCT_SELECT,
      });
      return toAdminRecord(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      throw error;
    }
  }
}
