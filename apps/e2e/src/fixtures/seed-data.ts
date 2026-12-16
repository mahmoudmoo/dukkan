import { E2E } from '../env';

export type SeedRole = 'admin' | 'shopper';

/**
 * Accounts created by the demo seed (apps/api/prisma/seed/catalog-data.ts), which global setup
 * runs before every suite. Journeys take them from here instead of hard-coding emails; the
 * passwords are the ones global setup seeded with.
 */
export interface SeedData {
  accounts: Record<SeedRole, { email: string; password: string; name: string }>;
  /** Number of products and categories the demo catalog has. */
  productCount: number;
  categoryKeys: readonly string[];
  /** The Sports category and its three products, which the storefront journeys walk through. */
  sports: {
    key: string;
    name: Record<'ar' | 'en', string>;
    products: Record<SportsProduct, SeedProduct>;
  };
}

/** A seed name in the journey's language (a plain switch keeps the lookup lint-clean). */
export function nameIn(name: Record<'ar' | 'en', string>, lang: 'ar' | 'en'): string {
  return lang === 'ar' ? name.ar : name.en;
}

export type SportsProduct = 'shoes' | 'mat' | 'bottle';

export interface SeedProduct {
  slug: string;
  name: Record<'ar' | 'en', string>;
  /** Price as the storefront writes it, e.g. `1,850`. */
  price: string;
  stock: number;
}

export const seedData: SeedData = {
  accounts: {
    admin: { email: 'admin@dukkan.test', password: E2E.adminPassword, name: 'Dukkan Admin' },
    shopper: { email: 'shopper@dukkan.test', password: E2E.shopperPassword, name: 'Mona Adel' },
  },
  productCount: 13,
  categoryKeys: ['electronics', 'sports', 'fashion', 'home'],
  sports: {
    key: 'sports',
    name: { ar: 'رياضة', en: 'Sports' },
    products: {
      shoes: {
        slug: 'air-running-shoes',
        name: { ar: 'جزمة جري إير', en: 'Air Running Shoes' },
        price: '1,850',
        stock: 20,
      },
      mat: {
        slug: 'yoga-mat',
        name: { ar: 'مات يوجا', en: 'Yoga Mat' },
        price: '450',
        stock: 40,
      },
      bottle: {
        slug: 'steel-water-bottle',
        name: { ar: 'زمزمية ستانلس', en: 'Steel Water Bottle' },
        price: '320',
        stock: 3,
      },
    },
  },
};
