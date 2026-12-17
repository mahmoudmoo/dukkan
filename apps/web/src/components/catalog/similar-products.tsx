import { getTranslations } from 'next-intl/server';

import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { SIMILAR_COUNT } from '@/lib/catalog/query';
import { fetchSimilarProducts } from '@/lib/catalog/server';
import { formatPrice } from '@/lib/format';
import type { ProductDetail } from '@dukkan/shared';

import { CatalogError } from './catalog-error';
import { ProductImage } from './product-image';

import type { ReactNode } from 'react';

/** One row that scrolls sideways on a phone, and a grid from the small breakpoint up. */
const ROW =
  'flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] sm:overflow-visible sm:pb-0';
const ITEM = 'w-[240px] flex-none snap-start sm:w-auto';

function SimilarSection({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <section aria-labelledby="similar-products" className="flex flex-col gap-3.5">
      <h2 id="similar-products" className="font-display text-2xl font-black">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * "Similar products": the products closest in meaning to this one, from the stored vectors
 * (the API falls back to the newest of its category while it has no vector yet). The whole
 * section is left out when there is nothing to show.
 */
export async function SimilarProducts({
  product,
  locale,
}: Readonly<{ product: ProductDetail; locale: Locale }>) {
  const t = await getTranslations({ locale, namespace: 'catalog.product' });
  const items = await fetchSimilarProducts(product.slug, SIMILAR_COUNT).catch(() => undefined);
  if (items === undefined) {
    return (
      <SimilarSection title={t('similar')}>
        <CatalogError />
      </SimilarSection>
    );
  }
  if (items === null || items.length === 0) return null;
  return (
    <SimilarSection title={t('similar')}>
      <ul className={ROW} data-testid="similar-products">
        {items.map((item) => (
          <li key={item.id} className={ITEM}>
            <Link
              href={`/p/${item.slug}`}
              className="focus-visible:ring-ring hover:border-indigo flex items-center gap-3 rounded-[18px] border-2 border-[#eee8ff] bg-white p-2.5 text-[#1a1033] focus-visible:ring-2 focus-visible:outline-none"
            >
              <ProductImage
                src={item.imageUrl}
                alt=""
                width={64}
                height={64}
                className="size-16 flex-none rounded-xl object-cover"
              />
              <span className="flex flex-col">
                <span className="text-sm font-bold">
                  {locale === 'ar' ? item.nameAr : item.nameEn}
                </span>
                <span className="font-display text-primary text-[15px] font-extrabold">
                  {formatPrice(item.priceEgp, locale)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SimilarSection>
  );
}

/** The loading row, under the section heading (`title` is the translated "Similar products"). */
export function SimilarProductsSkeleton({ title }: Readonly<{ title: string }>) {
  return (
    <SimilarSection title={title}>
      <div className={ROW}>
        {Array.from({ length: SIMILAR_COUNT }, (_, index) => (
          <Skeleton key={index} className={`h-[88px] rounded-[18px] ${ITEM}`} />
        ))}
      </div>
    </SimilarSection>
  );
}
