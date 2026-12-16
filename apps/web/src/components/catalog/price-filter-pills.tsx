'use client';

import { useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { PRICE_FILTERS, type PriceFilter } from '@/lib/catalog/price-filter';
import { cn } from '@/lib/utils';

/**
 * Any / Under 1,000 / Under 2,000. The choice lives in the URL (`?price=u1000`), so it survives
 * a reload and can be shared; the server renders the filtered first page.
 */
export function PriceFilterPills({ value }: Readonly<{ value: PriceFilter }>) {
  const t = useTranslations('catalog.price');
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function pick(filter: PriceFilter) {
    if (filter === value) return;
    startTransition(() => {
      router.replace(filter === 'any' ? pathname : { pathname, query: { price: filter } }, {
        scroll: false,
      });
    });
  }

  return (
    <div role="group" aria-label={t('label')} aria-busy={pending} className="flex flex-wrap gap-2">
      {PRICE_FILTERS.map((filter) => {
        const active = filter === value;
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={active}
            onClick={() => {
              pick(filter);
            }}
            className={cn(
              'focus-visible:ring-ring min-h-[42px] rounded-full border-2 px-[18px] py-2 font-bold transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
              active
                ? 'border-indigo bg-indigo text-white'
                : 'text-indigo hover:bg-lilac border-[#e4def5] bg-white',
            )}
          >
            {/* Keys are the closed PRICE_FILTERS union. */}
            {t(filter)}
          </button>
        );
      })}
    </div>
  );
}
