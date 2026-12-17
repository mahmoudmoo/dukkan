import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { ProductEditor } from '@/components/admin/products/product-editor';
import { ErrorState } from '@/components/ui/error-state';
import { routing } from '@/i18n/routing';
import { loadCategoryOptions } from '@/lib/admin/category-options';
import { ProductIdSchema } from '@dukkan/shared';

import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin.products.form' });
  return { title: t('editTitle') };
}

/** Edit page. The product itself loads in the browser (with the admin's session cookies). */
export default async function EditProductPage({ params }: Readonly<PageProps>) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale) || !ProductIdSchema.safeParse(id).success) notFound();
  const categories = await loadCategoryOptions(locale);
  if (categories === null) {
    const t = await getTranslations({ locale, namespace: 'admin.products' });
    return <ErrorState title={t('loadError')} />;
  }

  return <ProductEditor id={id} categories={categories} />;
}
