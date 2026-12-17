import { apiBaseUrl } from '@/lib/api-url';
import {
  CategoryListSchema,
  ProductDetailSchema,
  ProductPageSchema,
  SimilarProductsResponseSchema,
  type Category,
  type ProductDetail,
  type ProductPage,
  type ProductSummary,
} from '@dukkan/shared';

import { CATALOG_CACHE_TAG } from './cache-tag';
import { productListSearch, type ProductListParams } from './query';

/**
 * Catalog reads for server components. They call the API directly (no browser, no cookies:
 * the catalog is public) and cache each answer for a minute, so a busy page costs the API one
 * request per minute (an admin save drops them at once, see `refresh.ts`). Every answer is parsed with the shared schemas: a changed API fails
 * loudly here instead of rendering half a page.
 */
const REVALIDATE_SECONDS = 60;

/** The API answered with an error or something that is not the catalog. */
export class CatalogUnavailableError extends Error {
  constructor(readonly status: number) {
    super(`Catalog request failed with ${status}`);
    this.name = 'CatalogUnavailableError';
  }
}

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${apiBaseUrl()}${path}`, {
    headers: { accept: 'application/json' },
    next: { revalidate: REVALIDATE_SECONDS, tags: [CATALOG_CACHE_TAG] },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new CatalogUnavailableError(response.status);
  return response.json();
}

interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

function parse<T>(schema: Schema<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new CatalogUnavailableError(502);
  return parsed.data;
}

export async function fetchCategories(): Promise<Category[]> {
  return parse(CategoryListSchema, await getJson('/categories'));
}

export async function fetchProducts(params: ProductListParams): Promise<ProductPage> {
  return parse(ProductPageSchema, await getJson(`/products?${productListSearch(params)}`));
}

/** The product, or `null` when no active product has this slug. */
export async function fetchProduct(slug: string): Promise<ProductDetail | null> {
  const body = await getJson(`/products/${encodeURIComponent(slug)}`);
  return body === null ? null : parse(ProductDetailSchema, body);
}

/**
 * Other products close in meaning to this one (the API compares stored vectors, no AI call),
 * or `null` when the product is no longer active.
 */
export async function fetchSimilarProducts(
  slug: string,
  limit: number,
): Promise<ProductSummary[] | null> {
  const body = await getJson(
    `/products/${encodeURIComponent(slug)}/similar?limit=${String(limit)}`,
  );
  return body === null ? null : parse(SimilarProductsResponseSchema, body).items;
}
