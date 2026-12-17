import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { CategoryPage, expectImagesLoaded, ProductPage } from '../src/pages/catalog-pages';
import { message } from '../src/support/messages';

test.describe('storefront home', () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
  });

  test('the hero image loads first and every image loads', async ({ page, homePage }) => {
    await expect(homePage.heroImage).toHaveAttribute('fetchpriority', 'high');
    await expect(homePage.heroImage).toHaveAttribute('loading', 'eager');
    await expectImagesLoaded(page);
  });

  test('shows the four categories and eight featured products', async ({ homePage, seedData }) => {
    await expect(homePage.categories.getByRole('link')).toHaveCount(seedData.categoryKeys.length);
    await expect(homePage.featured.getByRole('listitem')).toHaveCount(8);
  });
});

test('home → category → product, with the price filter on the way', async ({
  page,
  homePage,
  lang,
  seedData,
  a11y,
}) => {
  const { sports } = seedData;
  const { shoes, mat, bottle } = sports.products;

  await homePage.goto();
  await homePage.categoryCard(nameIn(sports.name, lang)).click();

  const category = new CategoryPage(page, lang, sports.key);
  await expect(page).toHaveURL((url) => url.pathname === `/${lang}/c/${sports.key}`);
  await expect(category.heading).toHaveText(nameIn(sports.name, lang));
  await expect(category.resultCount).toContainText('3');
  await expect(category.productCards).toHaveCount(3);
  await expect(category.pricePill('any')).toHaveAttribute('aria-pressed', 'true');
  await expectImagesLoaded(page);
  await a11y.expectNoSeriousViolations(page);

  // "Under 1,000" keeps the mat and the bottle; the URL carries the filter.
  await category.filterByPrice('u1000');
  await expect(page).toHaveURL((url) => url.searchParams.get('price') === 'u1000');
  await expect(category.productCards).toHaveCount(2);
  await expect(category.productLink(nameIn(mat.name, lang))).toBeVisible();
  await expect(category.productLink(nameIn(bottle.name, lang))).toBeVisible();
  await expect(category.productLink(nameIn(shoes.name, lang))).toHaveCount(0);

  await category.filterByPrice('u2000');
  await expect(category.productCards).toHaveCount(3);

  await category.productLink(nameIn(shoes.name, lang)).click();
  const product = new ProductPage(page, lang, shoes.slug);
  await expect(page).toHaveURL((url) => url.pathname === `/${lang}/p/${shoes.slug}`);
  await expect(product.heading).toHaveText(nameIn(shoes.name, lang));
  await expect(page.getByRole('main')).toContainText(shoes.price);
  await expect(page.getByText(message(lang, 'catalog.product.inStock'))).toBeVisible();
  // Similar products come from the stored vectors (fake embeddings here): four other products,
  // with the bottle and the mat among them, never the shoes themselves.
  await expect(product.similar.getByRole('link')).toHaveCount(4);
  await expect(
    product.similar.getByRole('link', { name: nameIn(bottle.name, lang) }),
  ).toBeVisible();
  await expect(product.similar.getByRole('link', { name: nameIn(mat.name, lang) })).toBeVisible();
  await expect(product.similar.getByRole('link', { name: nameIn(shoes.name, lang) })).toHaveCount(
    0,
  );
  await expectImagesLoaded(page);
  await a11y.expectNoSeriousViolations(page);

  await product.backLink(nameIn(sports.name, lang)).click();
  await expect(page).toHaveURL((url) => url.pathname === `/${lang}/c/${sports.key}`);
});

test('a low-stock product says how many are left and caps the quantity', async ({
  page,
  lang,
  seedData,
}) => {
  const { bottle } = seedData.sports.products;
  const product = new ProductPage(page, lang, bottle.slug);
  await product.goto();
  await product.expectLocalized();

  await expect(
    page.getByText(message(lang, 'catalog.product.lowStock').replace('{n}', String(bottle.stock))),
  ).toBeVisible();
  const increase = page.getByRole('button', { name: message(lang, 'catalog.product.increase') });
  for (let added = 1; added < bottle.stock; added += 1) {
    await increase.click();
  }
  await expect(page.locator('output')).toHaveText(String(bottle.stock));
  await expect(increase).toBeDisabled();
});

// The status code is not asserted: with a `loading.tsx` the response starts streaming (200)
// before the page decides it is missing, so the not-found page is what proves the 404.
for (const path of ['/c/no-such-category', '/p/no-such-product']) {
  test(`${path} shows the not-found page`, async ({ page, lang }) => {
    await page.goto(`/${lang}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      message(lang, 'common.notFoundTitle'),
    );
  });
}
