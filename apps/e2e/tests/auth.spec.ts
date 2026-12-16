import { randomUUID } from 'node:crypto';

import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

test.describe('shopper sign-up, sign-out and sign-in', () => {
  test('a new shopper signs up, signs out and signs back in, landing where they started', async ({
    page,
    lang,
    storeHeader,
    signInPage,
    signUpPage,
  }) => {
    const name = 'Mona E2E';
    const email = `shopper-${randomUUID()}@e2e.dukkan.test`;
    const password = 'e2e-shopper-password';

    await page.goto(`/${lang}/search`);
    await storeHeader.signInLink.click();
    await expect(page).toHaveURL(`/${lang}/sign-in?next=%2Fsearch`);
    await signInPage.expectRendered();
    await signInPage.expectLocalized();

    await signInPage.goToSignUp();
    await expect(page).toHaveURL(`/${lang}/sign-up?next=%2Fsearch`);
    await signUpPage.expectRendered();
    await signUpPage.signUp(name, email, password);
    await expect(page).toHaveURL(`/${lang}/search`);
    await storeHeader.expectSignedInAs(name);

    await storeHeader.signOut(name);

    await storeHeader.signInLink.click();
    await signInPage.signIn(email, password);
    await expect(page).toHaveURL(`/${lang}/search`);
    await storeHeader.expectSignedInAs(name);
  });

  test('a wrong password shows a localized error and stays on the page', async ({
    page,
    lang,
    seedData,
    signInPage,
  }) => {
    await signInPage.goto();
    await signInPage.signIn(seedData.accounts.shopper.email, 'not-the-password');
    await expect(page.getByRole('alert')).toHaveText(
      message(lang, 'auth.errors.INVALID_CREDENTIALS'),
    );
    await expect(page).toHaveURL(`/${lang}/sign-in`);
  });

  test('the header search opens the search page with the query', async ({
    page,
    lang,
    homePage,
    storeHeader,
  }) => {
    await homePage.goto();
    await storeHeader.search('running shoes');
    await expect(page).toHaveURL(`/${lang}/search?q=running%20shoes`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('running shoes');
  });

  test('sign-in and sign-up pages have no serious accessibility violations', async ({
    page,
    a11y,
    signInPage,
    signUpPage,
  }) => {
    await signInPage.goto();
    await signInPage.expectRendered();
    await a11y.expectNoSeriousViolations(page);
    await signUpPage.goto();
    await signUpPage.expectRendered();
    await a11y.expectNoSeriousViolations(page);
  });

  test('the store header with the account menu open has no serious accessibility violations', async ({
    page,
    a11y,
    homePage,
    seedData,
    signedInAs,
    storeHeader,
  }) => {
    await signedInAs('shopper');
    await homePage.goto();
    await storeHeader.openAccountMenu(seedData.accounts.shopper.name);
    await a11y.expectNoSeriousViolations(page);
  });
});

test.describe('admin area', () => {
  test('a visitor is sent to sign in, then an admin lands in the admin shell', async ({
    page,
    lang,
    seedData,
    signInPage,
    adminPage,
  }) => {
    await adminPage.goto();
    await expect(page).toHaveURL(`/${lang}/sign-in?next=%2Fadmin`);
    await signInPage.signIn(seedData.accounts.admin.email, seedData.accounts.admin.password);
    await expect(page).toHaveURL(`/${lang}/admin`);
    await adminPage.expectShell();
    await adminPage.expectLocalized();
    await adminPage.openSection('orders');
    await expect(page).toHaveURL(`/${lang}/admin/orders`);
  });

  test('the admin shell has no serious accessibility violations', async ({
    page,
    a11y,
    signedInAs,
    adminPage,
  }) => {
    await signedInAs('admin');
    await adminPage.goto();
    await adminPage.expectShell();
    await a11y.expectNoSeriousViolations(page);
  });

  test('a signed-in customer gets the ordinary 404 page', async ({ page, lang, signedInAs }) => {
    await signedInAs('shopper');
    const response = await page.goto(`/${lang}/admin`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      message(lang, 'common.notFoundTitle'),
    );
    await expect(
      page.getByRole('navigation', { name: message(lang, 'admin.navLabel') }),
    ).toHaveCount(0);
  });
});
