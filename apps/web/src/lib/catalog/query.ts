/** Products per page on the category listing; "Load more" fetches the next page of this size. */
export const CATEGORY_PAGE_SIZE = 12;
/** Products in the home page's "Featured products" grid. */
export const FEATURED_COUNT = 8;
/** Products in the product page's "Similar products" row. */
export const SIMILAR_COUNT = 4;

export interface ProductListParams {
  category?: string | undefined;
  maxPrice?: number | undefined;
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'newest';
  page?: number;
  pageSize?: number;
}

/** `GET /products` query string for these filters (only the ones that are set). */
export function productListSearch(params: ProductListParams): string {
  const search = new URLSearchParams();
  if (params.category !== undefined) search.set('category', params.category);
  if (params.maxPrice !== undefined) search.set('maxPrice', String(params.maxPrice));
  if (params.sort !== undefined) search.set('sort', params.sort);
  if (params.page !== undefined) search.set('page', String(params.page));
  if (params.pageSize !== undefined) search.set('pageSize', String(params.pageSize));
  return search.toString();
}
