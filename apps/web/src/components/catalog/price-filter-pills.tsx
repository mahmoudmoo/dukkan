'use client';

import { useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { PRICE_FILTERS, type PriceFilter } from '@/lib/catalog/price-filter';

import { FilterPill, filterHref } from './filter-pill';

export interface PriceFilterPillsProps {
  value: PriceFilter;
  /** Other URL parameters to keep when the price changes (the search page's `q` and category). */
  keep?: Readonly<Record<string, string>>;
}

/**
 * Any / Under 1,000 / Under 2,000. The choice lives in the URL (`?price=u1000`), so it survives
 * a reload and can be shared; the server renders the filtered first page.
 */
export function PriceFilterPills({ value, keep = {} }: Readonly<PriceFilterPillsProps>) {
  const t = useTranslations('catalog.price');
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function pick(filter: PriceFilter) {
    if (filter === value) return;
    const query = filter === 'any' ? keep : { ...keep, price: filter };
    startTransition(() => {
      router.replace(filterHref(pathname, query), { scroll: false });
    });
  }

  return (
    <div role="group" aria-label={t('label')} aria-busy={pending} className="flex flex-wrap gap-2">
      {PRICE_FILTERS.map((filter) => (
        <FilterPill
          key={filter}
          active={filter === value}
          onClick={() => {
            pick(filter);
          }}
        >
          {/* Keys are the closed PRICE_FILTERS union. */}
          {t(filter)}
        </FilterPill>
      ))}
    </div>
  );
}
