import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { routing } from '@/i18n/routing';
import { getSiteUrl } from '@/lib/site-url';

import type { Metadata } from 'next';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/** Pre-renders the home page for every locale at build time (served from the CDN). */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'home.meta' });
  const site = getSiteUrl();
  const other = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;
  return {
    title: { absolute: t('title') },
    description: t('description'),
    alternates: {
      canonical: `${site}/${locale}`,
      // `hreflang` for every language plus the default for unmatched visitors.
      languages: {
        ar: `${site}/ar`,
        en: `${site}/en`,
        'x-default': `${site}/${routing.defaultLocale}`,
      },
    },
    openGraph: {
      type: 'website',
      siteName: 'Dukkan',
      title: t('title'),
      description: t('description'),
      url: `${site}/${locale}`,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      alternateLocale: other === 'ar' ? 'ar_EG' : 'en_US',
    },
    twitter: { card: 'summary_large_image', title: t('title'), description: t('description') },
  };
}

/** Placeholder home page until the storefront lands (DUK-17). */
export default async function HomePage({ params }: Readonly<HomePageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API for static rendering (see i18n/request.ts)
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'home' });
  const common = await getTranslations({ locale, namespace: 'common' });

  return (
    <div className="bg-lilac flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <span className="font-display text-indigo text-xl font-black">{common('appName')}</span>
        {/* The switcher reads the query string, which a static page only has in the browser. */}
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-display text-indigo text-4xl font-black sm:text-5xl">{t('title')}</h1>
        <p className="text-muted-foreground max-w-xl text-lg">{t('subtitle')}</p>
        {/* DELIBERATELY BROKEN (DUK-4 trace demo, reverted in the next commit): fails axe color-contrast. */}
        <p className="text-[#e5e5e5]">{t('subtitle')}</p>
      </main>
    </div>
  );
}
