import { useTranslations } from 'next-intl';

import { formatDiscount } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The yellow "-15%" badge in the top end corner of a product photo. */
export function DiscountBadge({
  percent,
  size = 'card',
}: Readonly<{ percent: number; size?: 'card' | 'page' }>) {
  const t = useTranslations('catalog');
  return (
    <span
      className={cn(
        'bg-accent-yellow absolute font-black text-[#1a1033]',
        size === 'page'
          ? 'end-[18px] top-[18px] rounded-xl px-3.5 py-1 text-base'
          : 'end-3 top-3 rounded-[10px] px-2.5 py-0.5 text-[13px]',
      )}
    >
      <span aria-hidden="true" dir="ltr">
        {formatDiscount(percent)}
      </span>
      <span className="sr-only">{t('discount', { percent })}</span>
    </span>
  );
}
