import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expectImagesLoaded } from '../src/pages/catalog-pages';

import type { Language } from '../src/env';
import type { Page, TestInfo } from '@playwright/test';

/** Where the docs-media workflow collects the files (`MEDIA_OUT`, else `apps/e2e/media-out`). */
export const OUT_DIR =
  process.env.MEDIA_OUT ?? fileURLToPath(new URL('../media-out', import.meta.url));

/** What the shopper searches for: no product is called this, the search understands it. */
export const gymQuery = (lang: Language): string =>
  lang === 'ar' ? 'حاجة للجيم' : 'something for the gym';

/** `desktop-ar`, `mobile-en`, … from the project name (`media-desktop-ar`). */
export const viewportOf = (info: TestInfo): string => info.project.name.replace(/^media-/, '');

/** Creates a folder under {@link OUT_DIR} and returns its path. */
export function outDir(...parts: string[]): string {
  const dir = path.join(OUT_DIR, ...parts);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- built from OUT_DIR and literals
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** One screenshot, `<name>-<viewport>.png`, once every image has loaded. */
export async function shoot(page: Page, info: TestInfo, name: string): Promise<void> {
  await expectImagesLoaded(page);
  await page.evaluate('document.fonts.ready');
  await page.screenshot({
    path: path.join(outDir('screenshots'), `${name}-${viewportOf(info)}.png`),
  });
}

/** A short beat between steps so a viewer can follow the recording. */
export async function beat(page: Page, ms = 900): Promise<void> {
  // A recording needs real time to pass; nothing here waits for the app's state.
  await page.waitForTimeout(ms);
}
