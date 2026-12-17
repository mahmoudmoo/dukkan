import { ArrowLeft } from 'lucide-react';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { CategoryChip } from '@/components/catalog/category-chip';
import { DiscountBadge } from '@/components/catalog/discount-badge';
import { PriceTag } from '@/components/catalog/price-tag';
import { ProductActions } from '@/components/catalog/product-actions';
import { ProductImage } from '@/components/catalog/product-image';
import { SimilarProducts, SimilarProductsSkeleton } from '@/components/catalog/similar-products';
import { StockStatus } from '@/components/catalog/stock-status';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { fetchProduct } from '@/lib/catalog/server';
import { getSiteUrl } from '@/lib/site-url';

import type { Metadata } from 'next';

interface ProductPageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/** Per request, like the home page: the catalog is read from the API (cached for a minute). */
export const dynamic = 'force-dynamic';

/** Open Graph wants an absolute image URL; seed and local uploads are paths on this site. */
function absoluteImage(imageUrl: string, site: string): string {
  return imageUrl.startsWith('/') ? `${site}${imageUrl}` : imageUrl;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const product = await fetchProduct(slug).catch(() => null);
  if (!product) return {};
  const site = getSiteUrl();
  const name = locale === 'ar' ? product.nameAr : product.nameEn;
  const description = locale === 'ar' ? product.descriptionAr : product.descriptionEn;
  const url = `${site}/${locale}/p/${product.slug}`;
  return {
    title: name,
    description,
    alternates: {
      canonical: url,
      languages: { ar: `${site}/ar/p/${product.slug}`, en: `${site}/en/p/${product.slug}` },
    },
    openGraph: {
      type: 'website',
      siteName: 'Dukkan',
      title: name,
      description,
      url,
      locale: locale === 'ar' ? 'ar_EG' : 'en_US',
      images: [{ url: absoluteImage(product.imageUrl, site), alt: name }],
    },
    twitter: { card: 'summary_large_image', title: name, description },
  };
}

/** Product page (prototype `s-product`). */
export default async function ProductPage({ params }: Readonly<ProductPageProps>) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the home page
  setRequestLocale(locale);
  // A failed API call throws to `error.tsx` (retry); an unknown or inactive product is a 404.
  const product = await fetchProduct(slug);
  if (!product) notFound();
  const t = await getTranslations({ locale, namespace: 'catalog.product' });
  const ar = locale === 'ar';
  const name = ar ? product.nameAr : product.nameEn;
  const categoryName = ar ? product.category.nameAr : product.category.nameEn;

  return (
    <>
      <Link
        href={`/c/${product.category.key}`}
        className="text-primary focus-visible:ring-ring flex items-center gap-1 self-start rounded-sm py-1.5 font-extrabold focus-visible:ring-2 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        {t('back', { category: categoryName })}
      </Link>
      <section className="flex flex-wrap gap-9">
        <div className="relative aspect-square max-h-[560px] flex-[1_1_440px] overflow-hidden rounded-[28px] bg-[#f3f0fa]">
          <ProductImage
            src={product.imageUrl}
            alt={name}
            fill
            preload
            loading="eager"
            fetchPriority="high"
            sizes="(min-width: 1240px) 600px, (min-width: 900px) 50vw, 100vw"
            className="object-cover"
          />
          {product.discountPercent === null ? null : (
            <DiscountBadge percent={product.discountPercent} size="page" />
          )}
        </div>
        <div className="flex flex-[1_1_380px] flex-col gap-3.5">
          <CategoryChip categoryKey={product.category.key} name={categoryName} size="page" />
          <h1 className="font-display text-[32px] leading-[1.2] font-black sm:text-[38px]">
            {name}
          </h1>
          <PriceTag
            priceEgp={product.priceEgp}
            compareAtPriceEgp={product.compareAtPriceEgp}
            size="page"
          />
          <p className="text-[17px] text-[#3a3152]">
            {ar ? product.descriptionAr : product.descriptionEn}
          </p>
          <StockStatus stockState={product.stockState} stockLeft={product.stockLeft} />
          <ProductActions
            productId={product.id}
            stockState={product.stockState}
            stockLeft={product.stockLeft}
          />
        </div>
      </section>
      <section aria-labelledby="similar-products" className="flex flex-col gap-3.5">
        <h2 id="similar-products" className="font-display text-2xl font-black">
          {t('similar')}
        </h2>
        <Suspense fallback={<SimilarProductsSkeleton />}>
          <SimilarProducts product={product} locale={locale} />
        </Suspense>
      </section>
    </>
  );
}
