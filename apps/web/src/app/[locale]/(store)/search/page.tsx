import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CategoryFilterPills } from '@/components/catalog/category-filter-pills';
import { CategoryProducts } from '@/components/catalog/category-products';
import { PriceFilterPills } from '@/components/catalog/price-filter-pills';
import { SearchResults } from '@/components/search/search-results';
import { routing } from '@/i18n/routing';
import { categoryNamesFor } from '@/lib/catalog/names';
import { maxPriceOf, readPriceFilter } from '@/lib/catalog/price-filter';
import { CATEGORY_PAGE_SIZE } from '@/lib/catalog/query';
import { fetchCategories, fetchProducts } from '@/lib/catalog/server';
import { formatNumber } from '@/lib/format';
import { readCategory, readQuery, searchPageQuery, type SearchPageState } from '@/lib/search-query';

import type { Metadata } from 'next';

type Param = string | string[];

interface SearchPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: Param; category?: Param; price?: Param }>;
}

/** Per request: the query and the filters are in the URL. */
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
  searchParams,
}: SearchPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'search' });
  const q = readQuery((await searchParams).q);
  // Result pages are endless query variations: keep them out of search engines.
  return { title: q ? t('title', { q }) : t('allTitle'), robots: { index: false, follow: true } };
}

/**
 * The search page (prototype `s-search`): `?q=` runs the hybrid search, and without a query it
 * lists every product. `?category=` and `?price=` filter both, and live only in the URL, so a
 * result page can be shared and reloaded as it is.
 */
export default async function SearchPage({ params, searchParams }: Readonly<SearchPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the home page
  setRequestLocale(locale);
  const raw = await searchParams;

  // A failed API call throws to `error.tsx` (retry).
  const categories = await fetchCategories();
  const q = readQuery(raw.q);
  const category = readCategory(
    raw.category,
    categories.map((candidate) => candidate.key),
  );
  const price = readPriceFilter(raw.price);
  const maxPrice = maxPriceOf(price);
  const categoryNames = categoryNamesFor(categories, locale);
  const filters = (
    <Filters
      options={categories.map((candidate) => ({
        key: candidate.key,
        name: locale === 'ar' ? candidate.nameAr : candidate.nameEn,
      }))}
      state={{ q, category, price }}
    />
  );

  if (q !== '') {
    return (
      <SearchResults
        // A new query or filter is a new search: start from its own loading state.
        key={JSON.stringify([q, category, price])}
        q={q}
        category={category}
        maxPrice={maxPrice}
        categoryNames={categoryNames}
        filters={filters}
      />
    );
  }

  const firstPage = await fetchProducts({
    category,
    maxPrice,
    page: 1,
    pageSize: CATEGORY_PAGE_SIZE,
  });
  const t = await getTranslations({ locale });
  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[30px] font-black">{t('search.allTitle')}</h1>
        <p className="text-muted-foreground text-sm font-semibold" data-testid="result-count">
          {t('catalog.productCount', { count: firstPage.total, n: formatNumber(firstPage.total) })}
        </p>
      </div>
      {filters}
      <div className="mt-2">
        <CategoryProducts
          key={JSON.stringify([category, price])}
          category={category}
          maxPrice={maxPrice}
          firstPage={firstPage}
          categoryNames={categoryNames}
        />
      </div>
    </section>
  );
}

/** Category pills, a divider, then price pills; each keeps the other filters and the query. */
function Filters({
  options,
  state,
}: Readonly<{
  options: readonly { key: string; name: string }[];
  state: SearchPageState;
}>) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CategoryFilterPills
        value={state.category}
        options={options}
        keep={searchPageQuery({ ...state, category: undefined })}
      />
      <span className="mx-1.5 hidden h-[26px] w-0.5 bg-[#e4def5] sm:block" aria-hidden="true" />
      <PriceFilterPills value={state.price} keep={searchPageQuery({ ...state, price: 'any' })} />
    </div>
  );
}
