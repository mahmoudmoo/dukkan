import { randomUUID } from 'node:crypto';

import { E2E } from '../src/env';
import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { CategoryPage, ProductPage } from '../src/pages/catalog-pages';
import { message } from '../src/support/messages';

import type { Browser } from '@playwright/test';

const ORIGIN = { origin: E2E.webUrl };
const CART_WRITE = { ...ORIGIN, 'X-Requested-With': 'dukkan' };

/**
 * A fresh shopper account that already holds one unit of the product in its cart, made in a browser context
 * of its own so the journey's browser stays a guest. Fresh per run: the seeded shopper's cart is
 * shared by every project running in parallel.
 */
async function shopperWithCart(browser: Browser, productId: string) {
  const email = `cart-${randomUUID()}@e2e.dukkan.test`;
  const password = 'e2e-cart-password';
  const context = await browser.newContext({ baseURL: E2E.webUrl });
  const signup = await context.request.post('/api/auth/signup', {
    data: { name: 'Cart E2E', email, password },
    headers: ORIGIN,
  });
  expect(signup.status(), 'sign up').toBe(201);
  const add = await context.request.post('/api/cart/items', {
    data: { productId, quantity: 1 },
    headers: CART_WRITE,
  });
  expect(add.status(), 'add to the account cart').toBe(200);
  await context.close();
  return { email, password };
}

/** A product's id, as the cart API wants it, from the public catalog. */
async function productId(browser: Browser, slug: string): Promise<string> {
  const context = await browser.newContext({ baseURL: E2E.webUrl });
  const response = await context.request.get(`/api/products/${slug}`);
  expect(response.ok(), `read ${slug}`).toBe(true);
  const { id } = (await response.json()) as { id: string };
  await context.close();
  return id;
}

test('a guest fills the cart, signs in at checkout and keeps it, merged with the account', async ({
  browser,
  page,
  lang,
  seedData,
  a11y,
  cartPage,
  signInPage,
  storeHeader,
}) => {
  const { shoes, mat, bottle } = seedData.sports.products;
  const shoesName = nameIn(shoes.name, lang);
  const matName = nameIn(mat.name, lang);
  const bottleName = nameIn(bottle.name, lang);
  const account = await shopperWithCart(browser, await productId(browser, mat.slug));

  // Two pairs of shoes from the product page; the toast links to the cart.
  const product = new ProductPage(page, lang, shoes.slug);
  await product.goto();
  await product.addToCart(2);
  await expect(page.getByText(message(lang, 'cart.added'))).toBeVisible();
  await expect(storeHeader.cartCount).toHaveText('2');

  // One bottle from its category card.
  const category = new CategoryPage(page, lang, seedData.sports.key);
  await category.goto();
  await category.addButton(bottleName).click();
  await expect(storeHeader.cartCount).toHaveText('3');
  await page.getByRole('link', { name: message(lang, 'cart.viewCart') }).click();
  await expect(page).toHaveURL(`/${lang}/cart`);

  await expect(cartPage.heading).toHaveText(message(lang, 'cart.title'));
  await expect(cartPage.lines).toHaveCount(2);
  await expect(cartPage.quantity(shoesName)).toHaveText('2');
  await a11y.expectNoSeriousViolations(page);

  await cartPage.increase(shoesName);
  await expect(cartPage.quantity(shoesName)).toHaveText('3');
  await cartPage.remove(bottleName);
  await expect(storeHeader.cartCount).toHaveText('3');
  await expect(cartPage.summary).toContainText('5,550');

  // Checkout asks a guest to sign in first, then carries on to checkout.
  await cartPage.checkout.click();
  await expect(page).toHaveURL(`/${lang}/sign-in?next=%2Fcheckout`);
  await signInPage.signIn(account.email, account.password);
  await expect(page).toHaveURL(`/${lang}/checkout`);

  // The guest's shoes joined the mat already in the account's cart.
  await cartPage.goto();
  await expect(cartPage.lines).toHaveCount(2);
  await expect(cartPage.quantity(shoesName)).toHaveText('3');
  await expect(cartPage.quantity(matName)).toHaveText('1');
  await expect(storeHeader.cartCount).toHaveText('4');
  await expect(cartPage.summary).toContainText('6,000');
  await expect(cartPage.checkout).toHaveAttribute('href', /\/checkout$/);
});

test('an empty cart says so, offers the products and has no serious accessibility violations', async ({
  page,
  lang,
  a11y,
  cartPage,
}) => {
  await cartPage.goto();
  await cartPage.expectLocalized();
  await expect(cartPage.emptyState).toBeVisible();
  await page.getByRole('link', { name: message(lang, 'cart.startShopping') }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/${lang}/search`);
  await a11y.expectNoSeriousViolations(page);
});
