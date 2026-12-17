import { expect, type Locator, type Page } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

import type { Language } from '../env';
import type { PriceFilter } from './catalog-pages';

/** The search page (`/[locale]/search?q=`): heading, count, category and price pills, results. */
export class SearchPage extends BasePage {
  protected override readonly path: string;

  constructor(page: Page, lang: Language, query = '') {
    super(page, lang);
    this.path = query === '' ? '/search' : `/search?q=${encodeURIComponent(query)}`;
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get resultCount(): Locator {
    return this.page.getByTestId('result-count');
  }

  /** Result cards: each is a list item of the grid holding one link to its product. */
  get productCards(): Locator {
    return this.page.getByRole('main').getByRole('article');
  }

  get matchBadges(): Locator {
    return this.page.getByTestId('match-badge');
  }

  get semanticChip(): Locator {
    return this.page.getByText(message(this.lang, 'search.semantic'), { exact: true });
  }

  productLink(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  pricePill(filter: PriceFilter): Locator {
    return this.page
      .getByRole('group', { name: message(this.lang, 'catalog.price.label') })
      .getByRole('button', { name: message(this.lang, `catalog.price.${filter}`), exact: true });
  }

  /** A category pill by its name, or "All" without one. */
  categoryPill(name?: string): Locator {
    return this.page
      .getByRole('group', { name: message(this.lang, 'search.categoryLabel') })
      .getByRole('button', {
        name: name ?? message(this.lang, 'search.allCategories'),
        exact: true,
      });
  }

  async filterByPrice(filter: PriceFilter): Promise<void> {
    await this.pricePill(filter).click();
    await expect(this.pricePill(filter)).toHaveAttribute('aria-pressed', 'true');
  }

  async filterByCategory(name?: string): Promise<void> {
    await this.categoryPill(name).click();
    await expect(this.categoryPill(name)).toHaveAttribute('aria-pressed', 'true');
  }
}
