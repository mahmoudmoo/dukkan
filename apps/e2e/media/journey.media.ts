import path from 'node:path';

import { expect, test } from '../src/fixtures';
import { nameIn } from '../src/fixtures/seed-data';
import { expectImagesLoaded } from '../src/pages/catalog-pages';
import { SearchPage } from '../src/pages/search-page';
import { beat, gymQuery, outDir, viewportOf } from './media-kit';

/**
 * The README's demo recording: search "حاجة للجيم" → the assistant proposes a product → the
 * shopper confirms → checkout with the test card. Saved as `demo.webm`; the docs-media workflow
 * turns it into `docs/media/demo.gif`. Runs only with `MEDIA=1`, in Arabic at desktop size.
 */
test.use({
  viewport: { width: 1280, height: 720 },
  video: { mode: 'on', size: { width: 1280, height: 720 } },
});

test('search → assistant proposes → confirm → checkout', async ({
  page,
  lang,
  seedData,
  signedInAs,
  storeHeader,
  assistant,
  cartPage,
  checkoutPage,
}, info) => {
  test.skip(viewportOf(info) !== 'desktop-ar', 'One recording, in Arabic at desktop size.');
  const bottleName = nameIn(seedData.sports.products.bottle.name, lang);
  await signedInAs('shopper');

  await page.goto(`/${lang}`);
  await expectImagesLoaded(page);
  await beat(page, 1_200);

  const search = new SearchPage(page, lang);
  await storeHeader.search(gymQuery(lang));
  await expect(search.productCards.first()).toBeVisible();
  await beat(page, 2_000);

  await assistant.open();
  await assistant.chip('gym');
  await expect(assistant.productCards.first()).toBeVisible();
  await beat(page, 1_500);
  await assistant.ask(`ضيف ${bottleName}`);
  await expect(assistant.confirmCard).toContainText(bottleName);
  await beat(page, 1_800);
  await assistant.answer(true);
  await beat(page, 1_200);

  await cartPage.goto();
  await expect(cartPage.lines).not.toHaveCount(0);
  await beat(page);
  await cartPage.checkout.click();
  await checkoutPage.fill();
  await beat(page);
  await checkoutPage.placeOrder.click();
  await expect(page.getByText(/^DK-\d+$/)).toBeVisible();
  await beat(page, 2_000);

  const video = page.video();
  await page.close();
  await video?.saveAs(path.join(outDir(), 'demo.webm'));
});
