import { test as base, expect } from '@playwright/test';

import { E2E, type Language } from '../env';
import { AdminPage } from '../pages/admin-page';
import { AdminProductsPage } from '../pages/admin-products-page';
import { AssistantDrawer } from '../pages/assistant-drawer';
import { SignInPage, SignUpPage } from '../pages/auth-pages';
import { CartPage } from '../pages/cart-page';
import { CheckoutPage, OrdersPage } from '../pages/checkout-pages';
import { HomePage } from '../pages/home-page';
import { StoreHeader } from '../pages/store-header';
import { a11y, type A11y } from './a11y';
import { ApiClient } from './api-client';
import { seedData, type SeedData } from './seed-data';
import { signInWith, type SignedInAs } from './sign-in';

interface Fixtures {
  apiClient: ApiClient;
  seedData: SeedData;
  a11y: A11y;
  signedInAs: SignedInAs;
  homePage: HomePage;
  storeHeader: StoreHeader;
  signInPage: SignInPage;
  signUpPage: SignUpPage;
  adminPage: AdminPage;
  adminProducts: AdminProductsPage;
  cartPage: CartPage;
  checkoutPage: CheckoutPage;
  ordersPage: OrdersPage;
  assistant: AssistantDrawer;
}

export interface Options {
  /** Set per Playwright project (`desktop-ar`, `mobile-en`, …); journeys run in each language. */
  lang: Language;
}

/**
 * The `test` every spec imports: Playwright's own plus `apiClient`, `seedData`, `a11y`,
 * `signedInAs` and page objects. Add a page object here when a new page gets its first journey.
 */
export const test = base.extend<Fixtures & Options>({
  lang: ['ar', { option: true }],
  apiClient: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: E2E.apiUrl,
      extraHTTPHeaders: { accept: 'application/json' },
    });
    await use(new ApiClient(context));
    await context.dispose();
  },
  // Playwright reads the fixture dependencies from this destructuring pattern; none are needed.
  // eslint-disable-next-line no-empty-pattern
  seedData: async ({}, use) => {
    await use(seedData);
  },
  // eslint-disable-next-line no-empty-pattern
  a11y: async ({}, use) => {
    await use(a11y);
  },
  signedInAs: async ({ page }, use) => {
    await use(signInWith(page));
  },
  homePage: async ({ page, lang }, use) => {
    await use(new HomePage(page, lang));
  },
  storeHeader: async ({ page, lang }, use) => {
    await use(new StoreHeader(page, lang));
  },
  signInPage: async ({ page, lang }, use) => {
    await use(new SignInPage(page, lang));
  },
  signUpPage: async ({ page, lang }, use) => {
    await use(new SignUpPage(page, lang));
  },
  adminPage: async ({ page, lang }, use) => {
    await use(new AdminPage(page, lang));
  },
  adminProducts: async ({ page, lang }, use) => {
    await use(new AdminProductsPage(page, lang));
  },
  cartPage: async ({ page, lang }, use) => {
    await use(new CartPage(page, lang));
  },
  checkoutPage: async ({ page, lang }, use) => {
    await use(new CheckoutPage(page, lang));
  },
  ordersPage: async ({ page, lang }, use) => {
    await use(new OrdersPage(page, lang));
  },
  assistant: async ({ page, lang }, use) => {
    await use(new AssistantDrawer(page, lang));
  },
});

export { expect };
