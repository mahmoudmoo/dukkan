import type { CategoryOption } from '@/components/admin/products/products-view';
import type { Locale } from '@/i18n/routing';
import { fetchCategories } from '@/lib/catalog/server';

/**
 * The categories as the admin product pages list them (key + name in the page's language), or
 * `null` when the catalog cannot be read right now.
 */
export async function loadCategoryOptions(locale: Locale): Promise<CategoryOption[] | null> {
  try {
    const categories = await fetchCategories();
    return categories.map(({ key, nameAr, nameEn }) => ({
      key,
      name: locale === 'ar' ? nameAr : nameEn,
    }));
  } catch {
    return null;
  }
}
