import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { freshShopperWith } from '../src/fixtures/shopper';
import { SearchPage } from '../src/pages/search-page';
import { gymQuery, shoot, viewportOf } from './media-kit';

/**
 * README media, not a test suite: screenshots of the real app (production builds, seeded
 * database) in both languages at both viewports, saved as `screenshots/<page>-<viewport>.png`
 * for `docs/screenshots/`. Runs only with `MEDIA=1` (playwright.config.ts), never in the e2e job.
 * The assistant is the scripted test model, like in every other journey; the pages, data and
 * flow are the real ones.
 */
test('store pages', async ({ page, lang, storeHeader }, info) => {
  await page.goto(`/${lang}`);
  await shoot(page, info, 'home');

  const search = new SearchPage(page, lang);
  await storeHeader.search(gymQuery(lang));
  await expect(search.productCards.first()).toBeVisible();
  await shoot(page, info, 'search');

  await page.goto(`/${lang}/p/yoga-mat`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shoot(page, info, 'product');
});

test('assistant proposing a product', async ({ page, lang, seedData, assistant }, info) => {
  const bottleName = nameIn(seedData.sports.products.bottle.name, lang);
  await page.goto(`/${lang}`);
  await assistant.open();
  await assistant.chip('gym');
  await expect(assistant.productCards.first()).toBeVisible();
  await assistant.ask(lang === 'ar' ? `ضيف ${bottleName}` : `add the ${bottleName}`);
  await expect(assistant.confirmCard).toContainText(bottleName);
  await shoot(page, info, 'assistant');
});

test('cart and checkout', async ({ page, cartPage, checkoutPage }, info) => {
  await freshShopperWith(page, 'yoga-mat');
  await cartPage.goto();
  await expect(cartPage.lines).toHaveCount(1);
  await shoot(page, info, 'cart');

  await checkoutPage.goto();
  await checkoutPage.fill();
  await shoot(page, info, 'checkout');
});

test('admin overview', async ({ page, signedInAs, adminPage }, info) => {
  test.skip(!viewportOf(info).startsWith('desktop'), 'The dashboard is shown at desktop size.');
  await signedInAs('admin');
  await adminPage.goto();
  await adminPage.expectShell();
  await shoot(page, info, 'admin');
});
