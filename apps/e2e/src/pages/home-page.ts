import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The storefront home (`/[locale]`): hero, occasion cards, categories and featured products. */
export class HomePage extends BasePage {
  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'home.hero.title'),
    );
    await expect(this.page).toHaveTitle(message(this.lang, 'home.meta.title'));
  }

  get heroImage(): Locator {
    return this.page.getByTestId('hero-image');
  }

  get categories(): Locator {
    return this.page.getByRole('region', { name: message(this.lang, 'home.categoriesHeading') });
  }

  get featured(): Locator {
    return this.page.getByRole('region', { name: message(this.lang, 'home.featured') });
  }

  /** The category card whose visible name is `name` (its accessible name adds the count). */
  categoryCard(name: string): Locator {
    return this.categories.getByRole('link').filter({ hasText: name });
  }

  /** The switcher shows the *other* language's own name. */
  async switchLanguage(): Promise<void> {
    const targetName = this.lang === 'ar' ? 'English' : 'عربي';
    await this.page.getByRole('button', { name: targetName }).click();
  }
}
