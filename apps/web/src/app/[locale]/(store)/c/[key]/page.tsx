import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CategoryProducts } from '@/components/catalog/category-products';
import { PriceFilterPills } from '@/components/catalog/price-filter-pills';
import { routing } from '@/i18n/routing';
import { categoryNamesFor } from '@/lib/catalog/names';
import { maxPriceOf, readPriceFilter } from '@/lib/catalog/price-filter';
import { CATEGORY_PAGE_SIZE } from '@/lib/catalog/query';
import { fetchCategories, fetchProducts } from '@/lib/catalog/server';
import { formatNumber } from '@/lib/format';
import { getSiteUrl } from '@/lib/site-url';

import type { Metadata } from 'next';

interface CategoryPageProps {
  params: Promise<{ locale: string; key: string }>;
  searchParams: Promise<{ price?: string | string[] }>;
}

/** Per request, like the home page: the catalog is read from the API (cached for a minute). */
export const dynamic = 'force-dynamic';

async function findCategory(key: string) {
  const categories = await fetchCategories();
  return { categories, category: categories.find((candidate) => candidate.key === key) };
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { locale, key } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const { category } = await findCategory(key).catch(() => ({ category: undefined }));
  if (!category) return {};
  const t = await getTranslations({ locale, namespace: 'catalog.category' });
  const name = locale === 'ar' ? category.nameAr : category.nameEn;
  const site = getSiteUrl();
  return {
    title: name,
    description: t('metaDescription', { name, count: formatNumber(category.productCount) }),
    alternates: {
      canonical: `${site}/${locale}/c/${category.key}`,
      languages: { ar: `${site}/ar/c/${category.key}`, en: `${site}/en/c/${category.key}` },
    },
  };
}

/** Category listing (prototype `s-category`): title, count, price pills and the product grid. */
export default async function CategoryPage({ params, searchParams }: Readonly<CategoryPageProps>) {
  const { locale, key } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the home page
  setRequestLocale(locale);
  const priceFilter = readPriceFilter((await searchParams).price);
  const maxPrice = maxPriceOf(priceFilter);

  // A failed API call throws to `error.tsx` (retry); an unknown key is a 404.
  const { categories, category } = await findCategory(key);
  if (!category) notFound();
  const firstPage = await fetchProducts({
    category: category.key,
    maxPrice,
    page: 1,
    pageSize: CATEGORY_PAGE_SIZE,
  });
  const t = await getTranslations({ locale, namespace: 'catalog' });

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[30px] font-black">
          {locale === 'ar' ? category.nameAr : category.nameEn}
        </h1>
        <p className="text-muted-foreground text-sm font-semibold" data-testid="result-count">
          {t('productCount', { count: firstPage.total, n: formatNumber(firstPage.total) })}
        </p>
      </div>
      <PriceFilterPills value={priceFilter} />
      <div className="mt-2">
        <CategoryProducts
          // A new filter is a new list: start from its own first page.
          key={priceFilter}
          category={category.key}
          maxPrice={maxPrice}
          firstPage={firstPage}
          categoryNames={categoryNamesFor(categories, locale)}
        />
      </div>
    </section>
  );
}
