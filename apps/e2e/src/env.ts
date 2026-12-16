/**
 * Where the E2E stack lives. Dedicated ports (not the dev defaults 4000/3000) so a running
 * `pnpm dev` never collides with, or gets reused by, a test run; a disposable database
 * (`pnpm db:test:up` → `db-test` on 5433) so a run never touches development data.
 */
const apiPort = Number(process.env.E2E_API_PORT ?? 4100);
const webPort = Number(process.env.E2E_WEB_PORT ?? 3100);

export const E2E = {
  apiPort,
  webPort,
  apiUrl: `http://localhost:${apiPort}`,
  webUrl: `http://localhost:${webPort}`,
  databaseUrl:
    process.env.E2E_DATABASE_URL ?? 'postgresql://dukkan:dukkan@localhost:5433/dukkan_test',
  /** Throwaway passwords of the seeded demo accounts; the database only lives on this machine/runner. */
  adminPassword: process.env.E2E_SEED_ADMIN_PASSWORD ?? 'e2e-admin-placeholder',
  shopperPassword: process.env.E2E_SEED_SHOPPER_PASSWORD ?? 'e2e-shopper-placeholder',
} as const;

export const LANGUAGES = ['ar', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Viewports every journey runs at (Engineering Standards §8: desktop and a 375 px phone). */
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 375, height: 812 },
} as const;
