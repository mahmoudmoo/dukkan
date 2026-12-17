'use client';

import { useLocale, useTranslations } from 'next-intl';

import { ProductImage } from '@/components/catalog/product-image';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { lineMax } from '@/lib/cart/cart-state';
import { useRemoveFromCart, useSetCartQuantity } from '@/lib/cart/use-cart';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CartLine } from '@dukkan/shared';

import { QuantityStepper } from './quantity-stepper';
import { useCartErrorToast } from './use-cart-feedback';

/**
 * One cart line: photo, name (links to the product), unit price, remove, stepper and line total.
 * A line whose product was hidden or sold out stays listed, says "No longer available", can only
 * be removed, and does not count in the total. A `flagged` line is one that checkout refused (sold
 * out or short of stock), marked for the shopper to look at.
 */
export function CartLineRow({
  line,
  flagged = false,
}: Readonly<{ line: CartLine; flagged?: boolean }>) {
  const t = useTranslations('cart');
  const locale = useLocale() as Locale;
  const name = locale === 'ar' ? line.nameAr : line.nameEn;
  const showError = useCartErrorToast();
  const setQuantity = useSetCartQuantity();
  const remove = useRemoveFromCart();

  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-4 rounded-[20px] border-2 border-[#eee8ff] bg-white p-3',
        !line.available && 'bg-[#faf8ff]',
        flagged && 'border-amber-300',
      )}
    >
      <div className="relative size-[92px] flex-none overflow-hidden rounded-[14px] bg-[#f3f0fa]">
        <ProductImage
          src={line.imageUrl}
          alt=""
          fill
          sizes="92px"
          className={cn('object-cover', !line.available && 'opacity-50')}
        />
      </div>
      <div className="flex min-w-0 flex-[1_1_180px] flex-col items-start gap-0.5">
        <Link
          href={`/p/${line.slug}`}
          className="focus-visible:ring-ring rounded-sm text-base font-bold text-[#1a1033] hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {name}
        </Link>
        <span className="text-[13px] text-[#5b4f7a]">
          {t('eachPrice', { price: formatPrice(line.unitPriceEgp, locale) })}
        </span>
        {line.available ? null : (
          <span className="rounded-full bg-[#fde7e4] px-2.5 py-0.5 text-xs font-bold text-[#9b1c13]">
            {t('unavailable')}
          </span>
        )}
        {flagged && line.available ? (
          <span className="rounded-full bg-[#fff0c2] px-2.5 py-0.5 text-xs font-bold text-[#6b4a00]">
            {t('review')}
          </span>
        ) : null}
        <button
          type="button"
          aria-label={t('removeItem', { name })}
          onClick={() => {
            remove.mutate(line.productId, { onError: showError });
          }}
          className="focus-visible:ring-ring rounded-sm py-1 text-[13px] font-bold text-[#b3261e] hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {t('remove')}
        </button>
      </div>
      <QuantityStepper
        label={t('quantityOf', { name })}
        value={line.quantity}
        max={lineMax(line)}
        disabled={!line.available}
        onChange={(quantity) => {
          setQuantity.mutate({ productId: line.productId, quantity }, { onError: showError });
        }}
      />
      <span
        className={cn(
          'font-display min-w-[110px] text-end text-[17px] font-black',
          !line.available && 'text-[#5b4f7a] line-through',
        )}
      >
        {formatPrice(line.lineTotalEgp, locale)}
      </span>
    </li>
  );
}
