import { AxeBuilder } from '@axe-core/playwright';

import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

const GUARD_ID = 'a11y-guard';

/**
 * Proves the accessibility check itself works in every language: a paragraph of real copy in
 * near-white on white must fail it. DUK-4 found the Arabic projects passing such a page while
 * English failed, so a silent gap here would let every Arabic page through.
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
  const copy = JSON.stringify(message(lang, 'home.subtitle'));
  await page.evaluate(`{
    const paragraph = document.createElement('p');
    paragraph.id = '${GUARD_ID}';
    paragraph.textContent = ${copy};
    paragraph.style.color = '#e5e5e5';
    paragraph.style.backgroundColor = '#ffffff';
    document.body.append(paragraph);
  }`);
  await expect(page.locator(`#${GUARD_ID}`)).toBeVisible();

  // Where axe files the paragraph (violation, needs review or pass), shown if the check misses it.
  const results = await new AxeBuilder({ page })
    .include(`#${GUARD_ID}`)
    .withRules(['color-contrast'])
    .analyze();
  const outcome = {
    violations: results.violations.flatMap((result) => result.nodes.map((node) => node.any)),
    incomplete: results.incomplete.flatMap((result) => result.nodes.map((node) => node.any)),
    passes: results.passes.flatMap((result) => result.nodes.map((node) => node.any)),
  };

  await expect(
    a11y.expectNoSeriousViolations(page),
    `low contrast not caught; axe filed it as ${JSON.stringify(outcome)}`,
  ).rejects.toThrow(/color-contrast/);
});
