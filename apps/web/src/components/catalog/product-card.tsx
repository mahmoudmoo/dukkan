import { useLocale, useTranslations } from 'next-intl';

import { AddToCartButton } from '@/components/cart/add-to-cart-button';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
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
  /** Search results only: how close the product is to the query (0–100), shown as a badge. */
  matchPercent?: number | null;
}

/** Card photo widths: one column on phones, about four on the 1240 px desktop column. */
export const CARD_IMAGE_SIZES = '(min-width: 1240px) 290px, (min-width: 640px) 45vw, 100vw';

/**
 * A product in a grid (home, category, search). The name is the one link; it stretches
 * over the whole card, so the photo opens the product too without a second tab stop. The "+"
 * button sits above that link and adds one unit to the cart.
 */
export function ProductCard({
  product,
  categoryName,
  eager = false,
  matchPercent = null,
}: Readonly<ProductCardProps>) {
  const t = useTranslations('catalog');
  const locale = useLocale() as Locale;
  const name = locale === 'ar' ? product.nameAr : product.nameEn;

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
        {matchPercent === null ? null : (
          <span
            className="bg-indigo absolute start-3 top-3 rounded-full px-[11px] py-[3px] text-xs font-extrabold text-white"
            data-testid="match-badge"
          >
            {t('match', { n: formatNumber(matchPercent) })}
          </span>
        )}
        {product.stockState === 'out_of_stock' ? (
          <span
            className={cn(
              'bg-indigo absolute start-3 rounded-full px-3 py-0.5 text-xs font-bold text-white',
              // Below the match badge when both are shown.
              matchPercent === null ? 'top-3' : 'top-11',
            )}
          >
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
          <AddToCartButton
            productId={product.id}
            name={name}
            soldOut={product.stockState === 'out_of_stock'}
          />
        </div>
      </div>
    </article>
  );
}
