import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { expectImagesLoaded } from '../src/pages/catalog-pages';
import { SearchPage } from '../src/pages/search-page';
import { message } from '../src/support/messages';

/** The five products the seed tags for the gym: shoes, mat, bottle, earbuds and watch. */
const GYM_RESULTS = 5;

test('header search → results → price and category filters, all kept in the URL', async ({
  page,
  lang,
  homePage,
  storeHeader,
  seedData,
  a11y,
}) => {
  const { mat, bottle, shoes } = seedData.sports.products;
  const search = new SearchPage(page, lang);

  await homePage.goto();
  // No product is called this: the words "for the gym" are what the search understands.
  await storeHeader.search('حاجة للجيم');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'حاجة للجيم');
  await search.expectLocalized();
  await expect(search.heading).toContainText('حاجة للجيم');
  await expect(search.semanticChip).toBeVisible();
  await expect(search.productCards).toHaveCount(GYM_RESULTS);
  await expect(search.resultCount).toContainText(String(GYM_RESULTS));
  await expect(search.productLink(nameIn(shoes.name, lang))).toBeVisible();
  await expectImagesLoaded(page);
  await a11y.expectNoSeriousViolations(page);

  // "Under 1,000" leaves the mat and the bottle, and keeps the query.
  await search.filterByPrice('u1000');
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('price') === 'u1000' && url.searchParams.get('q') === 'حاجة للجيم',
  );
  await expect(search.productCards).toHaveCount(2);
  await expect(search.productLink(nameIn(mat.name, lang))).toBeVisible();
  await expect(search.productLink(nameIn(bottle.name, lang))).toBeVisible();

  // Back to any price, then only Sports: the three sports products.
  await search.filterByPrice('any');
  await expect(page).toHaveURL((url) => !url.searchParams.has('price'));
  await expect(search.productCards).toHaveCount(GYM_RESULTS);
  await search.filterByCategory(nameIn(seedData.sports.name, lang));
  await expect(page).toHaveURL((url) => url.searchParams.get('category') === 'sports');
  await expect(search.productCards).toHaveCount(3);

  await search.filterByCategory();
  await expect(page).toHaveURL((url) => !url.searchParams.has('category'));
  await expect(search.productCards).toHaveCount(GYM_RESULTS);
});

test('a match by meaning shows its percent on the card', async ({ page, lang, seedData }) => {
  const { mat } = seedData.sports.products;
  const search = new SearchPage(page, lang, 'yoga mat');
  await search.goto();
  await expect(search.productLink(nameIn(mat.name, lang))).toBeVisible();
  // The percent comes from the fake embeddings; the words around it are the shipped copy.
  const badge = search.matchBadges.first();
  await expect(badge).toBeVisible();
  for (const part of message(lang, 'catalog.match').split('{n}')) {
    if (part.trim() !== '') await expect(badge).toContainText(part.trim());
  }
});

test('a search with no results offers example searches', async ({ page, lang, a11y }) => {
  // Checked against the seed: no word and, with the fake embeddings, no meaning matches this.
  const search = new SearchPage(page, lang, 'kkkkkkk');
  await search.goto();
  await expect(page.getByText(message(lang, 'search.empty'))).toBeVisible();
  const examples = page.getByRole('list', { name: message(lang, 'search.tryLabel') });
  await examples.getByRole('link', { name: message(lang, 'home.tryMeaning.example1') }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('q') === message(lang, 'home.tryMeaning.example1'),
  );
  await expect(search.productCards.first()).toBeVisible();
  await a11y.expectNoSeriousViolations(page);
});

test('without a query the page lists every product', async ({ page, lang, seedData }) => {
  const search = new SearchPage(page, lang);
  await search.goto();
  await expect(search.heading).toHaveText(message(lang, 'search.allTitle'));
  await expect(search.resultCount).toContainText(String(seedData.productCount));
  await search.filterByCategory(nameIn(seedData.sports.name, lang));
  await expect(search.productCards).toHaveCount(3);
});
