'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { apiFetch } from '@/lib/api/client';
import { CATEGORY_PAGE_SIZE, productListSearch } from '@/lib/catalog/query';
import { ProductPageSchema, type ProductPage } from '@dukkan/shared';

import { ProductGrid } from './product-grid';

export interface CategoryProductsProps {
  /** `undefined` lists every category (the search page without a query). */
  category: string | undefined;
  maxPrice: number | undefined;
  /** Page 1, rendered on the server. */
  firstPage: ProductPage;
  categoryNames: Readonly<Record<string, string>>;
}

async function fetchPage(category: string | undefined, maxPrice: number | undefined, page: number) {
  const search = productListSearch({ category, maxPrice, page, pageSize: CATEGORY_PAGE_SIZE });
  return ProductPageSchema.parse(await apiFetch<unknown>(`/products?${search}`));
}

/** A catalog grid (category page, or all products): the server's first page, then "Load more" fetches the next ones here. */
export function CategoryProducts({
  category,
  maxPrice,
  firstPage,
  categoryNames,
}: Readonly<CategoryProductsProps>) {
  const t = useTranslations();
  const query = useInfiniteQuery({
    queryKey: ['products', { category, maxPrice }],
    queryFn: ({ pageParam }) => fetchPage(category, maxPrice, pageParam),
    initialPageParam: 1,
    initialData: { pages: [firstPage], pageParams: [1] },
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    // The server page is fresh; do not refetch it as soon as the grid mounts.
    staleTime: 60_000,
  });

  const products = query.data.pages.flatMap((page) => page.items);
  if (products.length === 0) {
    return (
      <EmptyState
        title={maxPrice === undefined ? t('catalog.empty') : t('catalog.emptyFiltered')}
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="w-full">
        <ProductGrid products={products} categoryNames={categoryNames} eagerCount={4} />
      </div>
      {query.isFetchNextPageError ? (
        <div className="w-full">
          <ErrorState
            title={t('catalog.loadMoreError')}
            retryLabel={t('common.retry')}
            onRetry={() => {
              void query.fetchNextPage();
            }}
          />
        </div>
      ) : query.hasNextPage ? (
        <Button
          variant="secondary"
          className="text-indigo min-h-12 rounded-[14px] border-2 px-6 text-base font-bold"
          loading={query.isFetchingNextPage}
          onClick={() => {
            void query.fetchNextPage();
          }}
        >
          {query.isFetchingNextPage ? t('catalog.loadingMore') : t('catalog.loadMore')}
        </Button>
      ) : null}
    </div>
  );
}
