import { getTranslations } from 'next-intl/server';

import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { SIMILAR_COUNT } from '@/lib/catalog/query';
import { fetchProducts } from '@/lib/catalog/server';
import { formatPrice } from '@/lib/format';
import type { ProductDetail } from '@dukkan/shared';

import { CatalogError } from './catalog-error';
import { ProductImage } from './product-image';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5';

/**
 * "Similar products" for now means other featured products of the same category. DUK-17
 * replaces this with products close in meaning (embedding similarity).
 */
export async function SimilarProducts({
  product,
  locale,
}: Readonly<{ product: ProductDetail; locale: Locale }>) {
  const t = await getTranslations({ locale, namespace: 'catalog.product' });
  const page = await fetchProducts({
    category: product.category.key,
    sort: 'featured',
    pageSize: SIMILAR_COUNT + 1,
  }).catch(() => null);
  if (page === null) return <CatalogError />;
  const items = page.items.filter((item) => item.id !== product.id).slice(0, SIMILAR_COUNT);
  if (items.length === 0) {
    return <p className="text-muted-foreground">{t('similarEmpty')}</p>;
  }
  return (
    <ul className={GRID}>
      {items.map((item) => (
        <li key={item.id}>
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
  );
}

export function SimilarProductsSkeleton() {
  return (
    <div className={GRID}>
      {Array.from({ length: SIMILAR_COUNT }, (_, index) => (
        <Skeleton key={index} className="h-[88px] rounded-[18px]" />
      ))}
    </div>
  );
}
