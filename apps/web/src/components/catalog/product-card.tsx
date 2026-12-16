import { Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { ProductSummary } from '@dukkan/shared';

import { CategoryChip } from './category-chip';
import { DiscountBadge } from './discount-badge';
import { PriceTag } from './price-tag';
import { ProductImage } from './product-image';

export interface ProductCardProps {
  product: ProductSummary;
  categoryName: string;
  /** Load the photo eagerly (cards above the fold). */
  eager?: boolean;
}

/** Card photo widths: one column on phones, about four on the 1240 px desktop column. */
export const CARD_IMAGE_SIZES = '(min-width: 1240px) 290px, (min-width: 640px) 45vw, 100vw';

/**
 * A product in a grid (home, category, later search). The name is the one link; it stretches
 * over the whole card, so the photo opens the product too without a second tab stop. The "+"
 * button sits above that link; it adds to the cart from DUK-11, until then it only explains.
 */
export function ProductCard({ product, categoryName, eager = false }: Readonly<ProductCardProps>) {
  const t = useTranslations('catalog');
  const locale = useLocale() as Locale;
  const name = locale === 'ar' ? product.nameAr : product.nameEn;
  const hintId = `add-hint-${product.id}`;

  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_1px_0_#eae5f5,0_6px_20px_rgba(36,18,95,0.07)]">
      <div className="relative aspect-square overflow-hidden bg-[#f3f0fa]">
        <ProductImage
          src={product.imageUrl}
          alt=""
          fill
          sizes={CARD_IMAGE_SIZES}
          loading={eager ? 'eager' : 'lazy'}
          className="object-cover"
        />
        {product.discountPercent === null ? null : (
          <DiscountBadge percent={product.discountPercent} />
        )}
        {product.stockState === 'out_of_stock' ? (
          <span className="bg-indigo absolute start-3 top-3 rounded-full px-3 py-0.5 text-xs font-bold text-white">
            {t('product.outOfStock')}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-4 pt-3.5 pb-4">
        <CategoryChip categoryKey={product.categoryKey} name={categoryName} />
        <h3 className="mt-0.5 text-base font-bold text-[#1a1033]">
          <Link
            href={`/p/${product.slug}`}
            className="focus-visible:ring-ring rounded-sm after:absolute after:inset-0 after:content-[''] focus-visible:ring-2 focus-visible:outline-none"
          >
            {name}
          </Link>
        </h3>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
          <PriceTag priceEgp={product.priceEgp} compareAtPriceEgp={product.compareAtPriceEgp} />
          <button
            type="button"
            aria-disabled="true"
            aria-label={t('addToCart')}
            aria-describedby={hintId}
            title={t('addToCartSoon')}
            className="bg-indigo focus-visible:ring-ring relative z-10 flex size-[46px] flex-none cursor-not-allowed items-center justify-center rounded-[14px] text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <Plus className="size-5" strokeWidth={2.6} aria-hidden="true" />
          </button>
          <span id={hintId} hidden>
            {t('addToCartSoon')}
          </span>
        </div>
      </div>
    </article>
  );
}
