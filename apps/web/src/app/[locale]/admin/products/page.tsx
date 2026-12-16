import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { routing } from '@/i18n/routing';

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

/** Placeholder inside the admin shell until the admin issue for this section fills it. */
export default async function AdminProductsPage({ params }: Readonly<PageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'admin.products' });

  return (
    <>
      <h1 className="font-display text-[26px] font-bold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('comingSoon')}</p>
    </>
  );
}
