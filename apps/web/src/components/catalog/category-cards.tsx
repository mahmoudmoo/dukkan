import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';

import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { categoryLook } from '@/lib/catalog/categories';
import { formatNumber } from '@/lib/format';
import type { Category } from '@dukkan/shared';

const GRID = 'grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5';

/** The home page's four tinted category cards: name, product count and a photo. */
export function CategoryCards({ categories }: Readonly<{ categories: readonly Category[] }>) {
  const t = useTranslations('catalog');
  const locale = useLocale() as Locale;
  return (
    <ul className={GRID}>
      {categories.map((category) => {
        const look = categoryLook(category.key);
        return (
          <li key={category.key}>
            <Link
              href={`/c/${category.key}`}
              className="focus-visible:ring-ring flex min-h-24 items-center justify-between gap-3 rounded-[22px] px-5 py-[18px] text-[#1a1033] transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              style={{ backgroundColor: look.tint }}
            >
              <span className="flex flex-col">
                <span className="font-display text-xl font-black">
                  {locale === 'ar' ? category.nameAr : category.nameEn}
                </span>
                <span className="text-[13px] font-semibold">
                  {t('productCount', {
                    count: category.productCount,
                    n: formatNumber(category.productCount),
                  })}
                </span>
              </span>
              <Image
                src={look.image}
                alt=""
                width={64}
                height={64}
                className="size-16 flex-none rounded-2xl object-cover"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryCardsSkeleton() {
  return (
    <div className={GRID} data-testid="category-cards-skeleton">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-24 rounded-[22px]" />
      ))}
    </div>
  );
}
