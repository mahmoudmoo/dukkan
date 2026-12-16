import { MeSchema } from '@dukkan/shared';

import { E2E } from '../src/env';
import { expect, test } from '../src/fixtures';

// Cookie sessions through the web origin's /api/* proxy, run once by the `api` project. The
// browser context keeps the cookies, exactly as it will for the storefront's sign-in form.
test.describe('Session through the web proxy', () => {
  test('a seeded shopper signs in, reads /me, refreshes and signs out', async ({
    page,
    signedInAs,
    seedData,
  }) => {
    await signedInAs('shopper');

    const me = await page.request.get('/api/me');
    expect(me.status()).toBe(200);
    expect(MeSchema.parse(await me.json())).toMatchObject({
      email: seedData.accounts.shopper.email,
      role: 'CUSTOMER',
    });

    const origin = { origin: E2E.webUrl };
    const refreshed = await page.request.post('/api/auth/refresh', { headers: origin });
    expect(refreshed.status()).toBe(200);

    const out = await page.request.post('/api/auth/logout', { headers: origin });
    expect(out.status()).toBe(204);
    expect((await page.request.get('/api/me')).status()).toBe(401);
  });

  test('the seeded admin signs in as ADMIN', async ({ page, signedInAs }) => {
    await signedInAs('admin');

    const me = await page.request.get('/api/me');
    expect(MeSchema.parse(await me.json()).role).toBe('ADMIN');
  });

  test('tokens travel only as HttpOnly cookies, never in the body', async ({ page, seedData }) => {
    const { email, password } = seedData.accounts.shopper;
    const res = await page.request.post('/api/auth/login', {
      data: { email, password },
      headers: { origin: E2E.webUrl },
    });

    expect(Object.keys((await res.json()) as object)).toEqual(['user']);
    const cookies = await page.context().cookies();
    const access = cookies.find((cookie) => cookie.name === 'access_token');
    expect(access?.httpOnly).toBe(true);
    expect(access?.sameSite).toBe('Lax');
  });
});
