import { E2E } from '../src/env';
import { expect, test } from '../src/fixtures';
import { freshShopperWith } from '../src/fixtures/shopper';
import { signInWith } from '../src/fixtures/sign-in';
import { AdminOrdersPage, AdminOverviewPage } from '../src/pages/admin-orders-page';
import { message } from '../src/support/messages';

/**
 * Admin orders journey. It places an order and moves it along, so it runs in the
 * `admin-writes-*` projects, after every storefront journey; the overview lists only the five
 * newest orders, and the storefront's own checkouts would otherwise push this one out.
 */
test('a new order shows on the overview, is shipped and delivered, and the shopper sees Delivered', async ({
  page,
  lang,
  browser,
  seedData,
  a11y,
  checkoutPage,
  ordersPage,
}, testInfo) => {
  // The shopper places an order with the test card.
  await freshShopperWith(page, seedData.sports.products.mat.slug);
  await checkoutPage.goto();
  await checkoutPage.fill();
  await checkoutPage.placeOrder.click();
  const placedNumber = page.getByText(/^DK-\d+$/);
  await expect(placedNumber).toBeVisible();
  const number = (await placedNumber.textContent()) ?? '';
  expect(number).toMatch(/^DK-\d+$/);

  // The admin works in a browser of their own.
  const { locale } = testInfo.project.use;
  const admin = await browser.newContext({
    baseURL: E2E.webUrl,
    ...(locale === undefined ? {} : { locale }),
  });
  const adminPage = await admin.newPage();
  await signInWith(adminPage)('admin');

  // Overview: the KPIs and the new order among the recent ones.
  const overview = new AdminOverviewPage(adminPage, lang);
  await overview.goto();
  await overview.expectLocalized();
  await expect(adminPage.getByRole('heading', { level: 1 })).toHaveText(
    message(lang, 'admin.overview.title'),
  );
  await expect(overview.kpis.getByRole('listitem')).toHaveCount(5);
  await expect(overview.kpi('orders')).not.toBeEmpty();
  await expect(overview.recentOrder(number)).toBeVisible();
  await overview.expectNoSidewaysOverflow();
  await a11y.expectNoSeriousViolations(adminPage);

  // Its row opens the orders page with the order's details open.
  await overview.recentOrder(number).click();
  await expect(adminPage).toHaveURL(
    (url) => url.pathname === `/${lang}/admin/orders` && url.searchParams.has('open'),
  );
  const orders = new AdminOrdersPage(adminPage, lang);
  await expect(orders.table).toBeVisible();
  await orders.expectDetailsOpen(number);
  await orders.expectStatus(number, 'NEW');
  await orders.expectNoSidewaysOverflow();
  await a11y.expectNoSeriousViolations(adminPage);

  // New → Shipped → Delivered, each from the row's own button.
  await orders.markShipped(number).click();
  await orders.expectToast('markedShipped', number);
  await orders.expectStatus(number, 'SHIPPED');
  await orders.markDelivered(number).click();
  await orders.expectToast('markedDelivered', number);
  await orders.expectStatus(number, 'DELIVERED');
  await expect(orders.row(number).getByRole('button', { name: /./ })).toHaveCount(1);

  // A reload reads the stored status, not the optimistic one.
  await adminPage.reload();
  await orders.expectStatus(number, 'DELIVERED');
  await admin.close();

  // The shopper's My orders shows Delivered.
  await ordersPage.goto();
  await expect(ordersPage.rows.first()).toContainText(message(lang, 'orders.status.DELIVERED'));
});
