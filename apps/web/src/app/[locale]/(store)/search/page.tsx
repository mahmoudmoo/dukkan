import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { routing } from '@/i18n/routing';
import { readQuery } from '@/lib/search-query';

import type { Metadata } from 'next';

interface SearchPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}

export async function generateMetadata({ params }: SearchPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'search' });
  // Result pages are endless query variations: keep them out of search engines.
  return { title: t('metaTitle'), robots: { index: false, follow: true } };
}

/** Placeholder until hybrid search results land (DUK-16): the header's search box submits here. */
export default async function SearchPage({ params, searchParams }: Readonly<SearchPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'search' });
  const query = readQuery((await searchParams).q);

  return (
    <section className="flex flex-col gap-3.5">
      <h1 className="font-display text-[30px] font-black">
        {query ? t('title', { q: query }) : t('allTitle')}
      </h1>
      <p className="text-muted-foreground">{t('comingSoon')}</p>
    </section>
  );
}
