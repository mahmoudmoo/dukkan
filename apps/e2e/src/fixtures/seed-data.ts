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
}

export const seedData: SeedData = {
  accounts: {
    admin: { email: 'admin@dukkan.test', password: E2E.adminPassword, name: 'Dukkan Admin' },
    shopper: { email: 'shopper@dukkan.test', password: E2E.shopperPassword, name: 'Mona Adel' },
  },
  productCount: 13,
  categoryKeys: ['electronics', 'sports', 'fashion', 'home'],
};
