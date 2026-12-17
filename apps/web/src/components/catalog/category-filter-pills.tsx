'use client';

import { useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';

import { FilterPill, filterHref } from './filter-pill';

export interface CategoryFilterPillsProps {
  /** The chosen category key, or `undefined` for "All". */
  value: string | undefined;
  /** Every category, in menu order, with its name in the page language. */
  options: readonly { key: string; name: string }[];
  /** Other URL parameters to keep when the category changes (`q`, `price`). */
  keep?: Readonly<Record<string, string>>;
}

/** All + one pill per category (prototype search screen); the choice is `?category=` in the URL. */
export function CategoryFilterPills({
  value,
  options,
  keep = {},
}: Readonly<CategoryFilterPillsProps>) {
  const t = useTranslations('search');
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function pick(key: string | undefined) {
    if (key === value) return;
    const query = key === undefined ? keep : { ...keep, category: key };
    startTransition(() => {
      router.replace(filterHref(pathname, query), { scroll: false });
    });
  }

  return (
    <div
      role="group"
      aria-label={t('categoryLabel')}
      aria-busy={pending}
      className="flex flex-wrap gap-2"
    >
      <FilterPill
        active={value === undefined}
        onClick={() => {
          pick(undefined);
        }}
      >
        {t('allCategories')}
      </FilterPill>
      {options.map((option) => (
        <FilterPill
          key={option.key}
          active={option.key === value}
          onClick={() => {
            pick(option.key);
          }}
        >
          {option.name}
        </FilterPill>
      ))}
    </div>
  );
}
