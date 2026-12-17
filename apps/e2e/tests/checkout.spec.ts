import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { freshShopperWith } from '../src/fixtures/shopper';
import { TEST_CARD } from '../src/pages/checkout-pages';
import { message } from '../src/support/messages';

test('a shopper checks out with the test card and finds the order in My orders', async ({
  page,
  lang,
  seedData,
  a11y,
  checkoutPage,
  ordersPage,
  storeHeader,
}) => {
  const { mat } = seedData.sports.products;
  await freshShopperWith(page, mat.slug);

  await checkoutPage.goto();
  await checkoutPage.expectLocalized();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(message(lang, 'checkout.title'));
  // 450 is under the free-shipping line, so 50 shipping makes 500.
  await expect(checkoutPage.summary).toContainText(nameIn(mat.name, lang));
  await expect(checkoutPage.summary).toContainText('500');
  await a11y.expectNoSeriousViolations(page);

  await checkoutPage.fill();
  await checkoutPage.placeOrder.click();

  await expect(page).toHaveURL(
    (url) => url.pathname.startsWith(`/${lang}/orders/`) && url.pathname.endsWith('/placed'),
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    message(lang, 'orders.placed.title'),
  );
  await expect(page.getByText(/^DK-\d+$/)).toBeVisible();
  await expect(storeHeader.cartCount).toHaveText('0');
  await a11y.expectNoSeriousViolations(page);

  await page.getByRole('link', { name: message(lang, 'orders.placed.track') }).click();
  await expect(page).toHaveURL(`/${lang}/orders`);
  await expect(ordersPage.rows).toHaveCount(1);
  await expect(ordersPage.rows.first()).toContainText(message(lang, 'orders.status.NEW'));
  await expect(ordersPage.rows.first()).toContainText('500');
  await a11y.expectNoSeriousViolations(page);
});

test('a declined card places no order', async ({ page, checkoutPage, ordersPage }) => {
  await freshShopperWith(page, 'yoga-mat');

  await checkoutPage.goto();
  await checkoutPage.fill(TEST_CARD.declined);
  await checkoutPage.placeOrder.click();
  await checkoutPage.expectBanner('declined');
  await expect(page).toHaveURL(/\/checkout$/);

  await ordersPage.goto();
  await expect(ordersPage.emptyState).toBeVisible();
});

test('a double click on "Place order" places one order', async ({
  page,
  checkoutPage,
  ordersPage,
}) => {
  await freshShopperWith(page, 'yoga-mat');

  await checkoutPage.goto();
  await checkoutPage.fill();
  await checkoutPage.placeOrder.dblclick();
  await expect(page).toHaveURL(/\/orders\/[a-z0-9]+\/placed$/);

  await ordersPage.goto();
  await expect(ordersPage.rows).toHaveCount(1);
});

test('a signed-out visitor is sent to sign in before checkout and My orders', async ({
  page,
  lang,
}) => {
  await page.goto(`/${lang}/checkout`);
  await expect(page).toHaveURL(`/${lang}/sign-in?next=%2Fcheckout`);
  await page.goto(`/${lang}/orders`);
  await expect(page).toHaveURL(`/${lang}/sign-in?next=%2Forders`);
});
