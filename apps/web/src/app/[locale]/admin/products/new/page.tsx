import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { ProductForm } from '@/components/admin/products/product-form';
import { ErrorState } from '@/components/ui/error-state';
import { routing } from '@/i18n/routing';
import { loadCategoryOptions } from '@/lib/admin/category-options';

import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin.products.form' });
  return { title: t('newTitle') };
}

export default async function NewProductPage({ params }: Readonly<PageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const categories = await loadCategoryOptions(locale);
  if (categories === null) {
    const t = await getTranslations({ locale, namespace: 'admin.products' });
    return <ErrorState title={t('loadError')} />;
  }

  return <ProductForm categories={categories} />;
}
