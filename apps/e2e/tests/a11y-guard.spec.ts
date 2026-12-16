import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

const GUARD_ID = 'a11y-guard';

/**
 * Proves the accessibility check itself works in every language: a paragraph of real copy in
 * near-white on white must fail it. axe-core on its own skips Arabic text for contrast (see
 * `RTL_CONTRAST_RULE` in the a11y fixture), so without this guard a regression there would let
 * every Arabic page through.
 */
test('the accessibility check catches low-contrast text', async ({
  page,
  homePage,
  lang,
  a11y,
}) => {
  await homePage.goto();
  // Inject only once React has hydrated and the page has settled, and outside the React tree
  // (straight into <body>), so a re-render cannot drop the paragraph before axe sees it.
  await page.waitForLoadState('networkidle');
  // The e2e project has no DOM types, so the injection runs as a script string; the copy goes
  // in as JSON, never as markup.
  const copy = JSON.stringify(message(lang, 'home.hero.subtitle'));
  await page.evaluate(`{
    const paragraph = document.createElement('p');
    paragraph.id = '${GUARD_ID}';
    paragraph.textContent = ${copy};
    paragraph.style.color = '#e5e5e5';
    paragraph.style.backgroundColor = '#ffffff';
    document.body.append(paragraph);
  }`);
  await expect(page.locator(`#${GUARD_ID}`)).toBeVisible();

  await expect(a11y.expectNoSeriousViolations(page)).rejects.toThrow(/color-contrast/);
});
