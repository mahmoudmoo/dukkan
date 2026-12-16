import type { Me } from '@dukkan/shared';

export const adminUser: Me = {
  id: 'u-admin',
  name: 'Dukkan Admin',
  email: 'admin@dukkan.test',
  role: 'ADMIN',
};

export const shopperUser: Me = {
  id: 'u-shopper',
  name: 'Mona Shopper',
  email: 'shopper@dukkan.test',
  role: 'CUSTOMER',
};

/** The web app calls the API through its own origin (`/api/*`), which in jsdom is this origin. */
export const api = (path: string) => `${globalThis.location.origin}/api${path}`;
