import { expect, type Page } from '@playwright/test';

import { E2E } from '../env';
import { seedData, type SeedRole } from './seed-data';

/** Signs the page's browser context in as a seeded account. */
export type SignedInAs = (role: SeedRole) => Promise<void>;

/**
 * Signs in through the web origin's `/api/*` proxy, exactly like the login form, so the session
 * cookies land in the browser context as first-party cookies and every later page is signed in.
 * Faster and steadier than typing into the form in every journey; the login form has its own
 * journey. Needs the auth endpoints (DUK-6).
 */
export function signInWith(page: Page): SignedInAs {
  return async (role) => {
    const { email, password } =
      role === 'admin' ? seedData.accounts.admin : seedData.accounts.shopper;
    const response = await page.request.post('/api/auth/login', {
      data: { email, password },
      // A browser sends its Origin on every POST; the API's CSRF guard checks it.
      headers: { origin: E2E.webUrl },
    });
    expect(response.status(), `sign in as ${role}`).toBe(200);
  };
}
