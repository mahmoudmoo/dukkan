import { useLocale, useTranslations } from 'next-intl';

import type { Locale } from '@/i18n/routing';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface PriceTagProps {
  priceEgp: number;
  compareAtPriceEgp: number | null;
  size?: 'card' | 'page';
}

/** Red price with the struck-through "before" price; screen readers hear "Was …" for the old one. */
export function PriceTag({ priceEgp, compareAtPriceEgp, size = 'card' }: Readonly<PriceTagProps>) {
  const t = useTranslations('catalog');
  const locale = useLocale() as Locale;
  const old = compareAtPriceEgp === null ? null : formatPrice(compareAtPriceEgp, locale);
  const page = size === 'page';
  return (
    <p className={cn('flex leading-tight', page ? 'items-baseline gap-3' : 'flex-col')}>
      <span
        className={cn('font-display text-primary font-black', page ? 'text-[32px]' : 'text-[19px]')}
      >
        {formatPrice(priceEgp, locale)}
      </span>
      {old === null ? null : (
        <>
          <span className="sr-only">{t('wasPrice', { price: old })}</span>
          <del
            aria-hidden="true"
            className={cn('text-[#6e6489]', page ? 'text-[17px]' : 'text-[13px]')}
          >
            {old}
          </del>
        </>
      )}
    </p>
  );
}
