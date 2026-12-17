import { expect, type Locator, type Page } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

import type { Language } from '../env';

export type PriceFilter = 'any' | 'u1000' | 'u2000';

/** A category listing (`/[locale]/c/[key]`): heading, result count, price pills and grid. */
export class CategoryPage extends BasePage {
  protected override readonly path: string;

  constructor(page: Page, lang: Language, key: string) {
    super(page, lang);
    this.path = `/c/${key}`;
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get resultCount(): Locator {
    return this.page.getByTestId('result-count');
  }

  /** Product cards: each card is a list item of the grid and holds one link to its product. */
  get productCards(): Locator {
    return this.page.getByRole('main').getByRole('listitem');
  }

  productLink(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  pricePill(filter: PriceFilter): Locator {
    return this.page.getByRole('button', {
      name: message(this.lang, `catalog.price.${filter}`),
      exact: true,
    });
  }

  /** The "+" on a product's card, which adds one unit to the cart. */
  addButton(name: string): Locator {
    return this.page.getByRole('button', {
      name: message(this.lang, 'cart.addOne').replace('{name}', name),
      exact: true,
    });
  }

  async filterByPrice(filter: PriceFilter): Promise<void> {
    await this.pricePill(filter).click();
    await expect(this.pricePill(filter)).toHaveAttribute('aria-pressed', 'true');
  }
}

/** A product page (`/[locale]/p/[slug]`). */
export class ProductPage extends BasePage {
  protected override readonly path: string;

  constructor(page: Page, lang: Language, slug: string) {
    super(page, lang);
    this.path = `/p/${slug}`;
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  backLink(categoryName: string): Locator {
    return this.page.getByRole('link', {
      name: message(this.lang, 'catalog.product.back').replace('{category}', categoryName),
    });
  }

  /** Raises the quantity with the stepper `times` times, then adds it to the cart. */
  async addToCart(quantity: number): Promise<void> {
    const more = this.page.getByRole('button', {
      name: message(this.lang, 'catalog.product.increase'),
    });
    for (let step = 1; step < quantity; step += 1) await more.click();
    await expect(
      this.page
        .getByRole('group', { name: message(this.lang, 'catalog.product.quantity') })
        .locator('output'),
    ).toHaveText(String(quantity));
    await this.page
      .getByRole('button', { name: message(this.lang, 'catalog.addToCart'), exact: true })
      .click();
  }

  get similar(): Locator {
    return this.page.getByRole('region', { name: message(this.lang, 'catalog.product.similar') });
  }
}

/**
 * Every `<img>` in the page has finished loading with real pixels. next/image serves the
 * optimized file from `/_next/image`, so a wrong path, host or optimizer error shows up here.
 * Lazy images below the fold are switched to eager first so they are checked too. The e2e
 * project has no DOM types, hence the script strings.
 */
export async function expectImagesLoaded(page: Page): Promise<void> {
  await page.evaluate(`document.querySelectorAll('img[loading="lazy"]')
    .forEach((img) => { img.loading = 'eager'; })`);
  await expect
    .poll(
      () =>
        page.evaluate(`Array.from(document.images)
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.currentSrc || img.src)`),
      { message: 'images that did not load', timeout: 15_000 },
    )
    .toEqual([]);
}
