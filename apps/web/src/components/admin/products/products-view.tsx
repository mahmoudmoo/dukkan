'use client';

import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { ProductImage } from '@/components/catalog/product-image';
import { buttonVariants, Button } from '@/components/ui/button';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import { type Locale } from '@/i18n/routing';
import {
  INDEX_POLL_LIMIT_MS,
  useAdminProducts,
  useReindexProducts,
  useSetProductActive,
} from '@/lib/admin/products-api';
import { ApiRequestError } from '@/lib/api/client';
import { formatNumber, formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AdminProduct } from '@dukkan/shared';

import { IndexStatus } from './index-status';

/** At or below this many units the stock number turns amber ("Low"); 0 is red ("Out"). */
export const ADMIN_LOW_STOCK = 3;
/** The API takes one reindex a minute per admin; the buttons wait as long. */
export const REINDEX_COOLDOWN_MS = 60_000;

export interface CategoryOption {
  key: string;
  name: string;
}

function StockCell({ stock }: { stock: number }) {
  const t = useTranslations('admin.products');
  const level = stock <= 0 ? 'out' : stock <= ADMIN_LOW_STOCK ? 'low' : 'ok';
  return (
    <span
      data-stock-level={level}
      className={cn(
        'inline-flex items-baseline gap-1.5 font-semibold',
        level === 'out' && 'text-danger',
        level === 'low' && 'text-warning',
      )}
    >
      {formatNumber(stock)}
      {level === 'ok' ? null : (
        <span className="text-xs font-medium">
          {level === 'out' ? t('stockOut') : t('stockLow')}
        </span>
      )}
    </span>
  );
}

function PriceCell({ product, locale }: { product: AdminProduct; locale: Locale }) {
  const t = useTranslations('admin.products');
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="font-semibold">{formatPrice(product.priceEgp, locale)}</span>
      {product.compareAtPriceEgp === null ? null : (
        <span className="text-muted-foreground text-xs">
          <span className="sr-only">{t('oldPrice')} </span>
          <s>{formatPrice(product.compareAtPriceEgp, locale)}</s>
        </span>
      )}
    </span>
  );
}

function LoadingRows() {
  return (
    <div className="flex flex-col gap-2" data-testid="products-loading">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  );
}

/**
 * The admin product list (prototype `a-products`): search by name or slug, one row per product
 * with its photo, both names, category, price, stock, an "active" switch and the search-index
 * chip, 20 a page. Rows being embedded are refreshed every 3 s (for at most a minute); a failed
 * one can be retried, and "Re-index all" schedules every stale product (once a minute).
 */
export function ProductsView({ categories }: { categories: readonly CategoryOption[] }) {
  const t = useTranslations('admin.products');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pollUntil, setPollUntil] = useState(0);
  const [cooling, setCooling] = useState(false);
  const products = useAdminProducts(query, page, pollUntil);
  const setActive = useSetProductActive();
  const reindex = useReindexProducts();
  const categoryNames = useMemo(
    () => new Map(categories.map(({ key, name }) => [key, name])),
    [categories],
  );

  useEffect(() => {
    if (!cooling) return undefined;
    const timer = setTimeout(() => {
      setCooling(false);
    }, REINDEX_COOLDOWN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [cooling]);

  const nameOf = (product: AdminProduct) => (locale === 'ar' ? product.nameAr : product.nameEn);
  const otherNameOf = (product: AdminProduct) =>
    locale === 'ar' ? product.nameEn : product.nameAr;

  const startReindex = () => {
    setCooling(true);
    reindex.mutate(undefined, {
      onSuccess: ({ queued }) => {
        toast.show(t('reindexQueued', { count: queued }));
        if (queued > 0) setPollUntil(Date.now() + INDEX_POLL_LIMIT_MS);
        void products.refetch();
      },
      onError: (error) => {
        if (error instanceof ApiRequestError && error.status === 429) {
          toast.show(t('reindexTooSoon'), 'error');
        } else {
          setCooling(false);
          toast.show(t('reindexFailed'), 'error');
        }
      },
    });
  };

  const toggleActive = (product: AdminProduct, active: boolean) => {
    const name = nameOf(product);
    setActive.mutate(
      { id: product.id, active },
      {
        onSuccess: () => {
          toast.show(active ? t('shown', { name }) : t('hidden', { name }));
        },
        onError: () => {
          toast.show(t('toggleFailed', { name }), 'error');
        },
      },
    );
  };

  const submitSearch = () => {
    setQuery(draft.trim());
    setPage(1);
  };

  const data = products.data;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] font-bold">{t('title')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="min-h-11 rounded-[10px]"
            disabled={cooling}
            loading={reindex.isPending}
            onClick={startReindex}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {t('reindexAll')}
          </Button>
          <Link
            href="/admin/products/new"
            className={cn(
              buttonVariants({ variant: 'primary' }),
              'min-h-11 rounded-[10px] font-semibold',
            )}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('addProduct')}
          </Link>
        </div>
      </div>
      <p className="text-sm text-[#5B4F7A]">{t('indexHelp')}</p>

      <form
        role="search"
        className="flex max-w-md gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch();
        }}
      >
        <label htmlFor="admin-product-search" className="sr-only">
          {t('searchLabel')}
        </label>
        <Input
          id="admin-product-search"
          type="search"
          value={draft}
          placeholder={t('searchPlaceholder')}
          className="min-h-11 rounded-[10px] border-[#E4DEF5]"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" className="min-h-11 rounded-[10px]">
          <Search className="size-4" aria-hidden="true" />
          {t('searchSubmit')}
        </Button>
      </form>

      {products.isPending ? (
        <LoadingRows />
      ) : products.isError || data === undefined ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={tCommon('retry')}
          onRetry={() => {
            void products.refetch();
          }}
        />
      ) : data.items.length === 0 ? (
        query === '' ? (
          <EmptyState title={t('empty')} description={t('emptyBody')} />
        ) : (
          <EmptyState
            title={t('noMatches', { query })}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft('');
                  setQuery('');
                  setPage(1);
                }}
              >
                {t('clearSearch')}
              </Button>
            }
          />
        )
      ) : (
        <>
          <Table label={t('tableLabel')} className="min-w-[760px] bg-white">
            <thead>
              <tr>
                <TableHeaderCell>{t('columns.product')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.category')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.price')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.stock')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.active')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.searchIndex')}</TableHeaderCell>
                <TableHeaderCell>
                  <span className="sr-only">{t('columns.actions')}</span>
                </TableHeaderCell>
              </tr>
            </thead>
            <tbody>
              {data.items.map((product) => {
                const name = nameOf(product);
                return (
                  <tr key={product.id} data-testid="admin-product-row" data-slug={product.slug}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="bg-muted relative size-12 shrink-0 overflow-hidden rounded-xl">
                          <ProductImage
                            src={product.imageUrl}
                            alt=""
                            fill
                            sizes="48px"
                            className="object-cover"
                          />
                        </div>
                        <div className="flex min-w-0 flex-col">
                          <span className="font-semibold">{name}</span>
                          <span
                            className="text-muted-foreground text-xs"
                            lang={locale === 'ar' ? 'en' : 'ar'}
                          >
                            {otherNameOf(product)}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {categoryNames.get(product.categoryKey) ?? product.categoryKey}
                    </TableCell>
                    <TableCell>
                      <PriceCell product={product} locale={locale} />
                    </TableCell>
                    <TableCell>
                      <StockCell stock={product.stock} />
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={product.active}
                        aria-label={t('activeLabel', { name })}
                        disabled={setActive.isPending && setActive.variables.id === product.id}
                        onCheckedChange={(active) => {
                          toggleActive(product, active);
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <IndexStatus
                        status={product.embeddingStatus}
                        productName={name}
                        retrying={cooling}
                        onRetry={startReindex}
                      />
                    </TableCell>
                    <TableCell className="text-end">
                      <Link
                        href={`/admin/products/${product.id}`}
                        aria-label={t('editLabel', { name })}
                        className="inline-flex min-h-[38px] items-center rounded-[9px] border border-[#E4DEF5] bg-white px-3.5 text-sm font-semibold hover:bg-[#F6F3FD] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {t('edit')}
                      </Link>
                    </TableCell>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {data.totalPages > 1 ? (
            <nav aria-label={t('pagination')} className="flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => {
                  setPage((current) => current - 1);
                }}
              >
                <DirectionalIcon icon={ChevronLeft} />
                {t('previous')}
              </Button>
              <span className="text-muted-foreground text-sm" aria-live="polite">
                {t('pageOf', { page: data.page, total: data.totalPages })}
              </span>
              <Button
                variant="secondary"
                disabled={page >= data.totalPages}
                onClick={() => {
                  setPage((current) => current + 1);
                }}
              >
                {t('next')}
                <DirectionalIcon icon={ChevronRight} />
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
