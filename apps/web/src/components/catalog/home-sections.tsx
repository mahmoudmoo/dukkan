import type { Locale } from '@/i18n/routing';
import { categoryNamesFor } from '@/lib/catalog/names';
import { FEATURED_COUNT } from '@/lib/catalog/query';
import { fetchCategories, fetchProducts } from '@/lib/catalog/server';

import { CatalogError } from './catalog-error';
import { CategoryCards } from './category-cards';
import { ProductGrid } from './product-grid';

/*
 * The home page's two data sections. Each streams in behind its own skeleton and, when the API
 * is down, shows its own error with a retry while the rest of the page still works.
 */

/** Runs a catalog read; `null` when the API is down, so the section shows its error state. */
async function orNull<T>(read: Promise<T>): Promise<T | null> {
  return read.catch(() => null);
}

export async function HomeCategories() {
  const categories = await orNull(fetchCategories());
  return categories === null ? <CatalogError /> : <CategoryCards categories={categories} />;
}

export async function FeaturedProducts({ locale }: Readonly<{ locale: Locale }>) {
  const data = await orNull(
    Promise.all([fetchCategories(), fetchProducts({ sort: 'featured', pageSize: FEATURED_COUNT })]),
  );
  if (data === null) return <CatalogError />;
  const [categories, page] = data;
  return (
    <ProductGrid
      products={page.items}
      categoryNames={categoryNamesFor(categories, locale)}
      eagerCount={4}
    />
  );
}
