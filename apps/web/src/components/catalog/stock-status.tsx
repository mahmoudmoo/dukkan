import { useTranslations } from 'next-intl';

import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StockState } from '@dukkan/shared';

const DOT: Record<StockState, string> = {
  in_stock: 'bg-accent-mint',
  low_stock: 'bg-accent-yellow',
  out_of_stock: 'bg-danger',
};

const TEXT: Record<StockState, string> = {
  in_stock: 'text-success',
  low_stock: 'text-warning',
  out_of_stock: 'text-danger',
};

/** "In stock", "Only 3 left" or "Out of stock", with a colored dot. */
export function StockStatus({
  stockState,
  stockLeft,
}: Readonly<{ stockState: StockState; stockLeft: number | null }>) {
  const t = useTranslations('catalog.product');
  const label =
    stockState === 'in_stock'
      ? t('inStock')
      : stockState === 'low_stock'
        ? t('lowStock', { n: formatNumber(stockLeft ?? 0) })
        : t('outOfStock');
  return (
    <p
      className={cn(
        'inline-flex items-center gap-2 text-sm font-bold',
        // Keys are a closed union from the shared schema.
        // eslint-disable-next-line security/detect-object-injection
        TEXT[stockState],
      )}
    >
      {/* eslint-disable-next-line security/detect-object-injection -- closed union */}
      <span aria-hidden="true" className={cn('size-[9px] rounded-full', DOT[stockState])} />
      {label}
    </p>
  );
}
