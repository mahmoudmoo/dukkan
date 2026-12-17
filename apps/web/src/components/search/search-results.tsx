'use client';

import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { ProductGrid, ProductGridSkeleton } from '@/components/catalog/product-grid';
import { ErrorState } from '@/components/ui/error-state';
import { ApiRequestError, apiFetch } from '@/lib/api/client';
import { formatNumber } from '@/lib/format';
import { searchApiPath } from '@/lib/search-query';
import { SearchResponseSchema, type SearchResponse } from '@dukkan/shared';

import { TrySearchChips } from './try-search-chips';

import type { ReactNode } from 'react';

export interface SearchResultsProps {
  q: string;
  category: string | undefined;
  maxPrice: number | undefined;
  /** Category key → its name in the page language, for the cards. */
  categoryNames: Readonly<Record<string, string>>;
  /** The category and price pills, shown under the heading. */
  filters: ReactNode;
}

async function search(
  q: string,
  category: string | undefined,
  maxPrice: number | undefined,
): Promise<SearchResponse> {
  return SearchResponseSchema.parse(
    await apiFetch<unknown>(searchApiPath({ q, category, maxPrice })),
  );
}

function matchPercentsOf(response: SearchResponse): Record<string, number | null> {
  return Object.fromEntries(
    response.results.map((result) => [result.product.id, result.matchPercent]),
  );
}

/**
 * The results of one search (prototype `s-search`). They are fetched from the browser through
 * the same-origin `/api` proxy, so the API's per-IP rate limit counts each shopper rather than
 * the web server, and every filter change is a new query read from the URL.
 */
export function SearchResults({
  q,
  category,
  maxPrice,
  categoryNames,
  filters,
}: Readonly<SearchResultsProps>) {
  const t = useTranslations();
  const query = useQuery({
    queryKey: ['search', { q, category, maxPrice }],
    queryFn: () => search(q, category, maxPrice),
    staleTime: 60_000,
    // A 400 or 429 will not get better by asking again at once.
    retry: (failures, error) => !(error instanceof ApiRequestError) && failures < 2,
  });
  const data = query.data;
  const count = data?.results.length;

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[30px] font-black">{t('search.title', { q })}</h1>
        {data?.degraded === true ? null : (
          <span className="bg-indigo text-accent-yellow inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[13px] font-extrabold">
            <Sparkles className="size-3.5" aria-hidden="true" />
            {t('search.semantic')}
          </span>
        )}
        <p
          className="text-muted-foreground text-sm font-semibold"
          data-testid="result-count"
          aria-live="polite"
        >
          {count === undefined
            ? null
            : t('catalog.productCount', { count, n: formatNumber(count) })}
        </p>
      </div>
      {filters}
      {data?.degraded === true ? (
        <p className="text-muted-foreground text-sm" data-testid="degraded-note">
          {t('search.degraded')}
        </p>
      ) : null}
      <div className="mt-2">
        <SearchBody
          state={query.status}
          data={data}
          error={query.error}
          categoryNames={categoryNames}
          onRetry={() => {
            void query.refetch();
          }}
        />
      </div>
    </section>
  );
}

function SearchBody({
  state,
  data,
  error,
  categoryNames,
  onRetry,
}: Readonly<{
  state: 'pending' | 'error' | 'success';
  data: SearchResponse | undefined;
  error: Error | null;
  categoryNames: Readonly<Record<string, string>>;
  onRetry: () => void;
}>) {
  const t = useTranslations();
  if (state === 'pending') return <ProductGridSkeleton />;
  if (state === 'error' || data === undefined) {
    const rateLimited = error instanceof ApiRequestError && error.code === 'RATE_LIMITED';
    return (
      <ErrorState
        title={rateLimited ? t('search.rateLimited') : t('search.errorTitle')}
        {...(rateLimited ? {} : { description: t('catalog.errorHint') })}
        retryLabel={t('common.retry')}
        onRetry={onRetry}
      />
    );
  }
  if (data.results.length === 0) {
    return (
      <div className="bg-lilac flex flex-col items-center gap-3 rounded-[22px] px-6 py-9 text-center">
        <p className="font-semibold">{t('search.empty')}</p>
        <TrySearchChips label={t('search.tryLabel')} />
      </div>
    );
  }
  return (
    <ProductGrid
      products={data.results.map((result) => result.product)}
      categoryNames={categoryNames}
      eagerCount={4}
      matchPercents={matchPercentsOf(data)}
    />
  );
}
