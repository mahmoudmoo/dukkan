import type { Locale } from '@/i18n/routing';
import type { Category } from '@dukkan/shared';

/** Category key → its name in `locale`, for product cards. */
export function categoryNamesFor(
  categories: readonly Category[],
  locale: Locale,
): Record<string, string> {
  return Object.fromEntries(
    categories.map((category) => [
      category.key,
      locale === 'ar' ? category.nameAr : category.nameEn,
    ]),
  );
}
