import { Sparkles } from 'lucide-react';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { CategoryCardsSkeleton } from '@/components/catalog/category-cards';
import { FeaturedProducts, HomeCategories } from '@/components/catalog/home-sections';
import { ProductGridSkeleton } from '@/components/catalog/product-grid';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { FEATURED_COUNT } from '@/lib/catalog/query';
import { getSiteUrl } from '@/lib/site-url';

import type { Metadata } from 'next';

interface HomePageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Rendered per request (the catalog changes; the API answers are cached for a minute in
 * `lib/catalog/server.ts`). It cannot be pre-rendered at build time anyway: CI builds the web
 * app before the API it reads from is running.
 */
export const dynamic = 'force-dynamic';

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
      images: [{ url: `${site}/store/ba.jpg` }],
    },
    twitter: { card: 'summary_large_image', title: t('title'), description: t('description') },
  };
}

/** The storefront home (prototype `s-home`): hero, two occasion cards, try-by-meaning, categories, featured. */
export default async function HomePage({ params }: Readonly<HomePageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- next-intl's stable API (see i18n/request.ts)
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'home' });
  const tCatalog = await getTranslations({ locale, namespace: 'catalog' });
  const examples = [t('tryMeaning.example1'), t('tryMeaning.example2'), t('tryMeaning.example3')];

  // The store layout supplies the header, footer and `<main>`.
  return (
    <>
      <section className="flex flex-wrap gap-4">
        <div className="bg-primary flex min-h-[400px] flex-[2_1_560px] flex-wrap overflow-hidden rounded-[28px] text-white">
          <div className="flex flex-[1_1_320px] flex-col justify-center gap-4 p-6 sm:p-10">
            <span className="bg-accent-yellow self-start rounded-full px-3.5 py-1 text-[13px] font-extrabold text-[#1a1033]">
              {t('hero.tag')}
            </span>
            <h1 className="font-display text-4xl leading-[1.15] font-black sm:text-[44px]">
              {t('hero.title')}
            </h1>
            <p className="text-[17px]">{t('hero.subtitle')}</p>
            <div className="mt-1 flex flex-wrap gap-2.5">
              <button
                type="button"
                aria-disabled="true"
                aria-describedby="hero-ask-hint"
                title={tCatalog('assistantSoon')}
                className="text-primary flex min-h-[50px] cursor-not-allowed items-center gap-2 rounded-[14px] bg-white px-[22px] py-[13px] font-extrabold"
              >
                <Sparkles className="size-[18px]" aria-hidden="true" />
                {t('hero.ask')}
              </button>
              <span id="hero-ask-hint" hidden>
                {tCatalog('assistantSoon')}
              </span>
              <Link
                href="/search"
                className="flex min-h-[50px] items-center rounded-[14px] border-2 border-white px-5 py-[11px] font-bold text-white hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                {t('hero.browse')}
              </Link>
            </div>
          </div>
          <div className="relative min-h-[260px] flex-[1_1_280px]">
            <Image
              src="/store/ba.jpg"
              alt=""
              fill
              preload
              loading="eager"
              fetchPriority="high"
              sizes="(min-width: 1240px) 380px, (min-width: 640px) 50vw, 100vw"
              className="object-cover"
              data-testid="hero-image"
            />
          </div>
        </div>
        <nav aria-label={t('worlds.label')} className="flex flex-[1_1_300px] flex-col gap-4">
          <OccasionCard
            href="/c/sports"
            image="/store/bb.jpg"
            title={t('worlds.gymTitle')}
            subtitle={t('worlds.gymSubtitle')}
            panelClassName="bg-accent-mint text-[#0e1a2b]"
          />
          <OccasionCard
            href="/c/home"
            image="/store/bc.jpg"
            title={t('worlds.coffeeTitle')}
            subtitle={t('worlds.coffeeSubtitle')}
            panelClassName="bg-accent-yellow text-[#1a1033]"
          />
        </nav>
      </section>

      <section
        aria-labelledby="try-meaning"
        className="bg-lilac flex flex-wrap items-center gap-3.5 rounded-3xl px-[26px] py-[22px]"
      >
        <span className="bg-indigo flex size-[46px] flex-none items-center justify-center rounded-[14px]">
          <Sparkles className="text-accent-yellow size-6" aria-hidden="true" />
        </span>
        <div className="flex flex-[1_1_260px] flex-col">
          <h2 id="try-meaning" className="font-display text-[19px] font-extrabold">
            {t('tryMeaning.label')}
          </h2>
          <p className="text-muted-foreground text-[13px]">{t('tryMeaning.hint')}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {examples.map((example) => (
            <li key={example}>
              <Link
                href={{ pathname: '/search', query: { q: example } }}
                className="border-indigo text-indigo hover:bg-indigo focus-visible:ring-ring flex min-h-11 items-center rounded-full border-2 bg-white px-4 py-2 font-bold hover:text-white focus-visible:ring-2 focus-visible:outline-none"
              >
                {example}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="home-categories">
        <h2 id="home-categories" className="sr-only">
          {t('categoriesHeading')}
        </h2>
        <Suspense fallback={<CategoryCardsSkeleton />}>
          <HomeCategories />
        </Suspense>
      </section>

      <section aria-labelledby="home-featured" className="flex flex-col gap-4">
        <h2 id="home-featured" className="font-display text-[28px] font-black">
          {t('featured')}
        </h2>
        <Suspense fallback={<ProductGridSkeleton count={FEATURED_COUNT} />}>
          <FeaturedProducts locale={locale} />
        </Suspense>
      </section>
    </>
  );
}

interface OccasionCardProps {
  href: string;
  image: string;
  title: string;
  subtitle: string;
  panelClassName: string;
}

/** "Gym world" / "Coffee corner": a photo with a colored label, linking to a category. */
function OccasionCard({ href, image, title, subtitle, panelClassName }: OccasionCardProps) {
  return (
    <Link
      href={href}
      className="focus-visible:ring-ring relative min-h-[190px] flex-1 overflow-hidden rounded-3xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      <Image
        src={image}
        alt=""
        fill
        sizes="(min-width: 1240px) 400px, (min-width: 640px) 50vw, 100vw"
        className="object-cover"
      />
      <span
        className={`absolute start-3.5 bottom-3.5 flex flex-col rounded-2xl px-4 py-2.5 ${panelClassName}`}
      >
        <span className="font-display text-xl font-black">{title}</span>
        <span className="text-[13px] font-semibold">{subtitle}</span>
      </span>
    </Link>
  );
}
