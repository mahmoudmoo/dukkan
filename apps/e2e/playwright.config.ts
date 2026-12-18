import { defineConfig, devices, type Project } from '@playwright/test';

import { E2E, VIEWPORTS } from './src/env';

import type { Options } from './src/fixtures';

const isCi = Boolean(process.env.CI);

/** Language-independent API contract specs, run once by the `api` project. */
const API_SPECS = /(health|\.api)\.spec\.ts$/;
/**
 * Admin journeys that write to the shared database. They run after every other browser journey:
 * the storefront counts the seeded products (search totals, category pages), and the overview
 * lists only the newest orders, which the storefront's own checkouts would push out.
 */
const ADMIN_WRITE_SPECS = /admin-(products|orders)\.spec\.ts$/;

const LANGUAGE_LOCALES = [
  { lang: 'ar', locale: 'ar-EG' },
  { lang: 'en', locale: 'en-US' },
] as const;

/** One project per viewport × language: desktop-ar, desktop-en, mobile-ar, mobile-en. */
const browserProjects: Project<Options>[] = Object.entries(VIEWPORTS).flatMap(
  ([viewportName, viewport]) =>
    LANGUAGE_LOCALES.map(({ lang, locale }) => ({
      name: `${viewportName}-${lang}`,
      testIgnore: [API_SPECS, ADMIN_WRITE_SPECS],
      use: {
        ...(viewportName === 'mobile' ? devices['Pixel 7'] : devices['Desktop Chrome']),
        // Pixel 7 keeps touch and the mobile user agent; the size is the 375 px the design targets.
        viewport,
        locale,
        lang,
      },
    })),
);

/**
 * README media (apps/e2e/media, the docs-media workflow): screenshots at both viewports in both
 * languages and one recording of the demo journey. Opt-in with `MEDIA=1`, so the e2e job never
 * runs them.
 */
const mediaProjects: Project<Options>[] =
  process.env.MEDIA === '1'
    ? browserProjects.map(({ name = '', use }): Project<Options> => ({
        name: `media-${name}`,
        testDir: './media',
        testMatch: /\.media\.ts$/,
        ...(use ? { use } : {}),
      }))
    : [];

/**
 * Real stack, fake AI: the built API (`apps/api/dist`) and web app (`next start`) run against
 * the migrated + seeded disposable Postgres. AI_PROVIDER, EMBEDDING_PROVIDER and BLOB_PROVIDER
 * are forced to `fake` here and checked by `pnpm check:no-real-ai`. Build first
 * (`pnpm test:e2e` does, through turbo).
 */
export default defineConfig<Options>({
  testDir: './tests',
  globalSetup: './src/support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  ...(isCi ? { workers: 4 } : {}),
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: E2E.webUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Language-independent API contract checks run once, not per language and viewport.
    { name: 'api', testMatch: API_SPECS },
    ...browserProjects,
    // Admin journeys add products and orders, so they start once every storefront journey is done.
    ...browserProjects.map(({ name = '', use }): Project<Options> => ({
      name: `admin-writes-${name}`,
      testMatch: ADMIN_WRITE_SPECS,
      dependencies: browserProjects.map((project) => project.name ?? ''),
      ...(use ? { use } : {}),
    })),
    ...mediaProjects,
  ],
  webServer: [
    {
      command: 'node dist/src/main.js',
      cwd: '../api',
      url: `${E2E.apiUrl}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        API_PORT: String(E2E.apiPort),
        CORS_ORIGINS: E2E.webUrl,
        DATABASE_URL: E2E.databaseUrl,
        LOG_LEVEL: 'warn',
        AI_PROVIDER: 'fake',
        EMBEDDING_PROVIDER: 'fake',
        BLOB_PROVIDER: 'fake',
        // Test-only signing key; never a deployed value.
        JWT_ACCESS_SECRET: 'e2e-tests-only-jwt-secret-0123456789abcdef',
        // Every parallel journey signs in from the same IP: the production limit (5/min) would
        // fail the run, not the code. EnvSchema refuses a raised limit outside NODE_ENV=test.
        AUTH_RATE_LIMIT: '1000',
        ADMIN_EMAILS: 'admin@dukkan.test',
        // Deterministic Google stand-in (Standards §7); refused outside NODE_ENV=test.
        GOOGLE_TOKEN_VERIFIER: 'fake',
      },
    },
    {
      // Built here, not by turbo: next.config bakes the /api/* proxy target into the build, and the
      // E2E API listens on its own port, not the one a regular `pnpm build` points at.
      command: `pnpm exec next build && pnpm exec next start --port ${E2E.webPort}`,
      cwd: '../web',
      url: `${E2E.webUrl}/en`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        AI_PROVIDER: 'fake',
        NEXT_PUBLIC_API_URL: E2E.apiUrl,
        NEXT_PUBLIC_SITE_URL: E2E.webUrl,
      },
    },
  ],
});
