import { Injectable, NotFoundException } from '@nestjs/common';

import {
  type Category,
  ErrorCode,
  type ProductDetail,
  type ProductListQuery,
  type ProductPage,
} from '@dukkan/shared';

import { CatalogRepository } from './catalog.repository';
import { toProductDetail, toProductSummary, totalPagesOf } from './product-mappers';

/** The public, read-only catalog: what any visitor of the storefront can see. */
@Injectable()
export class CatalogService {
  constructor(private readonly catalog: CatalogRepository) {}

  /** Every category with its number of active products, in display order. */
  categories(): Promise<Category[]> {
    return this.catalog.listCategories();
  }

  /**
   * One page of active products, filtered and sorted. An unknown category is an empty page, not
   * an error, so a stale link shows "no products" instead of failing.
   */
  async products(query: ProductListQuery): Promise<ProductPage> {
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
    const record = await this.catalog.findActiveProductBySlug(slug);
    if (!record) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Product not found' });
    }
    return toProductDetail(record);
  }
}
