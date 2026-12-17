import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { message } from '../src/support/messages';

import type { Page } from '@playwright/test';

/**
 * The header's cart badge. While the drawer (a modal dialog) is open the rest of the page is
 * hidden from assistive tech, so the header has no `banner` role to find it by; the badge is
 * still on screen, which is what the shopper sees change.
 */
const cartBadge = (page: Page) => page.getByTestId('cart-count');

/** What the shopper types to ask for the bottle by name ("add …" / "ضيف …"). */
const addRequest = (lang: 'ar' | 'en', name: string) =>
  lang === 'ar' ? `ضيف ${name}` : `add the ${name}`;

// The API runs with AI_PROVIDER=fake here: a deterministic model that walks the real tools.
test('the assistant finds products and adds one to the cart only after "Yes"', async ({
  page,
  lang,
  seedData,
  a11y,
  assistant,
  cartPage,
}) => {
  const { bottle } = seedData.sports.products;
  const bottleName = nameIn(bottle.name, lang);
  await page.goto(`/${lang}`);
  await assistant.open();
  await a11y.expectNoSeriousViolations(page);

  await assistant.chip('gym');
  await expect(assistant.productCards.first()).toBeVisible();

  await assistant.ask(addRequest(lang, bottleName));
  await expect(assistant.confirmCard).toContainText(bottleName);
  // Nothing is in the cart until the shopper says yes.
  await expect(cartBadge(page)).toHaveText('0');
  await a11y.expectNoSeriousViolations(page);

  await assistant.answer(true);
  await expect(cartBadge(page)).toHaveText('1');
  await assistant.log.getByRole('link', { name: message(lang, 'assistant.viewCart') }).click();
  await expect(page).toHaveURL(`/${lang}/cart`);
  await expect(assistant.root).toBeHidden();
  await expect(cartPage.lines).toHaveCount(1);
  await expect(cartPage.quantity(bottleName)).toHaveText('1');
});

test('"No" leaves the cart empty, and Escape gives focus back', async ({
  page,
  lang,
  seedData,
  assistant,
  storeHeader,
  cartPage,
}) => {
  const bottleName = nameIn(seedData.sports.products.bottle.name, lang);
  await page.goto(`/${lang}`);
  await assistant.open();
  await assistant.ask(addRequest(lang, bottleName));
  await expect(assistant.confirmCard).toContainText(bottleName);
  await assistant.answer(false);
  await expect(assistant.log).toContainText(message(lang, 'assistant.declined'));

  await page.keyboard.press('Escape');
  await expect(assistant.root).toBeHidden();
  await expect(assistant.launcher).toBeFocused();
  await expect(storeHeader.cartCount).toHaveText('0');
  await cartPage.goto();
  await expect(cartPage.emptyState).toBeVisible();
});

test('"Ask the assistant about this" asks about the product on the page', async ({
  page,
  lang,
  seedData,
  assistant,
  storeHeader,
}) => {
  const { bottle } = seedData.sports.products;
  const bottleName = nameIn(bottle.name, lang);
  await page.goto(`/${lang}/p/${bottle.slug}`);
  await page.getByRole('button', { name: message(lang, 'catalog.product.askAbout') }).click();
  await expect(assistant.log).toContainText(
    message(lang, 'assistant.about').replace('{name}', bottleName),
  );
  await expect(assistant.productCards.first()).toBeVisible();

  // "Add it" means the product being viewed.
  await assistant.ask(lang === 'ar' ? 'ضيفه' : 'add it');
  await expect(assistant.confirmCard).toContainText(bottleName);
  await assistant.answer(true);
  await expect(cartBadge(page)).toHaveText('1');
  await page.keyboard.press('Escape');
  await expect(storeHeader.cartCount).toHaveText('1');
});
