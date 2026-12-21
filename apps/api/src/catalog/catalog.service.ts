import { Injectable, NotFoundException } from '@nestjs/common';

import {
  type Category,
  ErrorCode,
  type ProductDetail,
  type ProductListQuery,
  type ProductPage,
} from '@dukkan/shared';

import { CatalogCache } from '../cache/catalog-cache';
import { CatalogRepository } from './catalog.repository';
import { toProductDetail, toProductSummary, totalPagesOf } from './product-mappers';

/** Product list pages past this one are not cached. */
export const CACHED_PRODUCT_PAGES = 10;

/**
 * The public, read-only catalog: what any visitor of the storefront can see. Every answer goes
 * through the catalog cache (Redis), keyed by everything that shapes it.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly cache: CatalogCache,
  ) {}

  /** Every category with its number of active products, in display order. */
  categories(): Promise<Category[]> {
    return this.cache.remember('categories', () => this.catalog.listCategories());
  }

  /**
   * One page of active products, filtered and sorted. An unknown category is an empty page, not
   * an error, so a stale link shows "no products" instead of failing.
   */
  products(query: ProductListQuery): Promise<ProductPage> {
    // Deep pages are rare and each one is a new field: they go straight to the database.
    if (query.page > CACHED_PRODUCT_PAGES) return this.loadProducts(query);
    return this.cache.remember(productsField(query), () => this.loadProducts(query));
  }

  private async loadProducts(query: ProductListQuery): Promise<ProductPage> {
    const filter = { categoryKey: query.category, maxPriceEgp: query.maxPrice };
    const page = { offset: (query.page - 1) * query.pageSize, limit: query.pageSize };
    const [records, total] = await Promise.all([
      this.catalog.listActiveProducts(filter, query.sort, page),
      this.catalog.countActiveProducts(filter),
    ]);
    return {
      items: records.map(toProductSummary),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: totalPagesOf(total, query.pageSize),
    };
  }

  /**
   * An active product by slug.
   *
   * @throws NotFoundException for an unknown slug and for an inactive product alike, so the
   * storefront cannot tell a hidden product from a missing one.
   */
  async product(slug: string): Promise<ProductDetail> {
    // A missing product is not cached: the error is thrown before anything is stored.
    return this.cache.remember(`product:${slug}`, async () => {
      const record = await this.catalog.findActiveProductBySlug(slug);
      if (!record) {
        throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Product not found' });
      }
      return toProductDetail(record);
    });
  }
}

/**
 * The cache field for one product list: every query value, in a fixed order, so the same list
 * always lands on the same field and two different lists never share one.
 */
export function productsField(query: ProductListQuery): string {
  const parts = [
    `category=${query.category ?? ''}`,
    `maxPrice=${query.maxPrice ?? ''}`,
    `sort=${query.sort}`,
    `page=${query.page}`,
    `pageSize=${query.pageSize}`,
  ];
  return `products:${parts.join('&')}`;
}
