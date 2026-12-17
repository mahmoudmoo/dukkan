import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { ProductsView } from '@/components/admin/products/products-view';
import { routing } from '@/i18n/routing';
import { loadCategoryOptions } from '@/lib/admin/category-options';

import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin.products' });
  return { title: t('metaTitle') };
}

/** Product list. Category names come from the catalog; the table falls back to keys without it. */
export default async function AdminProductsPage({ params }: Readonly<PageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const categories = await loadCategoryOptions(locale);

  return <ProductsView categories={categories ?? []} />;
}
