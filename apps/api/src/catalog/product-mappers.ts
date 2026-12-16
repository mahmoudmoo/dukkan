import {
  type AdminProduct,
  discountPercent,
  type ProductDetail,
  type ProductSummary,
  stockStateOf,
} from '@dukkan/shared';

import type {
  AdminProductRecord,
  ProductDetailRecord,
  ProductSummaryRecord,
} from './catalog.repository';

/**
 * A storefront card. The exact stock count is only exposed when it is low ("Only 3 left"), so
 * the public API does not publish inventory levels.
 */
export function toProductSummary(record: ProductSummaryRecord): ProductSummary {
  return {
    id: record.id,
    slug: record.slug,
    nameAr: record.nameAr,
    nameEn: record.nameEn,
    categoryKey: record.categoryKey,
    priceEgp: record.priceEgp,
    compareAtPriceEgp: record.compareAtPriceEgp,
    discountPercent: discountPercent(record.priceEgp, record.compareAtPriceEgp),
    imageUrl: record.imageUrl,
    ...stockStateOf(record.stock),
  };
}

export function toProductDetail(record: ProductDetailRecord): ProductDetail {
  return {
    ...toProductSummary(record),
    descriptionAr: record.descriptionAr,
    descriptionEn: record.descriptionEn,
    category: {
      key: record.categoryKey,
      nameAr: record.categoryNameAr,
      nameEn: record.categoryNameEn,
    },
  };
}

export function toAdminProduct(record: AdminProductRecord): AdminProduct {
  return {
    id: record.id,
    slug: record.slug,
    nameAr: record.nameAr,
    nameEn: record.nameEn,
    descriptionAr: record.descriptionAr,
    descriptionEn: record.descriptionEn,
    categoryKey: record.categoryKey,
    priceEgp: record.priceEgp,
    compareAtPriceEgp: record.compareAtPriceEgp,
    discountPercent: discountPercent(record.priceEgp, record.compareAtPriceEgp),
    stock: record.stock,
    imageUrl: record.imageUrl,
    active: record.active,
    embeddingStatus: record.embeddingStatus,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** Number of pages for `total` items, at least 1 so an empty list still has a first page. */
export function totalPagesOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
