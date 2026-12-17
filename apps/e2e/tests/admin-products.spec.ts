import { E2E } from '../src/env';
import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { type ProductDraft } from '../src/pages/admin-products-page';
import { ProductPage } from '../src/pages/catalog-pages';
import { SearchPage } from '../src/pages/search-page';
import { message } from '../src/support/messages';

/**
 * Admin catalog journey. It adds a product to the shared database, so it runs in the
 * `catalog-admin-*` projects, after every storefront journey (which count the seeded products),
 * and it leaves the product inactive, where no shopper page shows it.
 */
test('create with a photo → indexed and searchable; new price on the store; hidden when off', async ({
  page,
  lang,
  browser,
  signedInAs,
  a11y,
  adminProducts: admin,
}, testInfo) => {
  // One word no seeded product has, so the keyword search finds this product only.
  const token = `zq${testInfo.project.name.replace(/[^a-z]/g, '')}${Date.now().toString(36)}`;
  const draft: ProductDraft = {
    nameAr: `غلاية زفير ${token}`,
    nameEn: `Zephyr Kettle ${token}`,
    descriptionAr: 'غلاية كهربا سريعة لمطبخ البيت',
    descriptionEn: 'A fast electric kettle for the home kitchen',
    category: nameIn({ ar: 'البيت', en: 'Home' }, lang),
    price: '700',
    stock: '3',
  };
  const name = lang === 'ar' ? draft.nameAr : draft.nameEn;

  await signedInAs('admin');
  await admin.goto();
  await admin.expectLocalized();
  await expect(admin.heading).toHaveText(message(lang, 'admin.products.title'));
  await expect(admin.table).toBeVisible();
  await admin.expectNoSidewaysOverflow();
  await a11y.expectNoSeriousViolations(page);

  // Create: the list shows it "Indexing…", then "Indexed" without a reload.
  await admin.openNew();
  await admin.fill(draft);
  await admin.uploadImage();
  await admin.expectNoSidewaysOverflow();
  await a11y.expectNoSeriousViolations(page);
  await admin.save();
  await admin.search(token);
  await expect(admin.row(name)).toHaveCount(1);
  await expect(admin.row(name).locator('[data-stock-level]')).toHaveAttribute(
    'data-stock-level',
    'low',
  );
  await admin.expectIndexed(name);
  const slug = await admin.row(name).getAttribute('data-slug');
  expect(slug).toBeTruthy();

  const search = new SearchPage(page, lang, token);
  await search.goto();
  await expect(search.productLink(name)).toBeVisible();

  // Edit the price: the product page (first visit) shows the new one.
  await admin.goto();
  await admin.search(token);
  await admin.edit(name);
  await admin.setPrice('650');
  await admin.save();
  const product = new ProductPage(page, lang, slug ?? '');
  await product.goto();
  await expect(product.heading).toHaveText(name);
  await expect(page.getByRole('main')).toContainText('650');

  // Deactivate: a shopper (a fresh browser, with nothing cached) no longer finds it.
  await admin.goto();
  await admin.search(token);
  await admin.setActive(name, false);
  const { locale } = testInfo.project.use;
  const shopper = await browser.newContext({
    baseURL: E2E.webUrl,
    ...(locale === undefined ? {} : { locale }),
  });
  const shopperPage = await shopper.newPage();
  const shopperSearch = new SearchPage(shopperPage, lang, token);
  await shopperSearch.goto();
  await expect(shopperPage.getByTestId('result-count')).not.toBeEmpty();
  await expect(shopperSearch.productLink(name)).toHaveCount(0);
  await new ProductPage(shopperPage, lang, slug ?? '').goto();
  await expect(shopperPage.getByRole('heading', { level: 1 })).toHaveText(
    message(lang, 'common.notFoundTitle'),
  );
  await shopper.close();
});
