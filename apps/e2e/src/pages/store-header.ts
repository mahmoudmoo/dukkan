import { expect, type Locator, type Page } from '@playwright/test';

import { message } from '../support/messages';

import type { Language } from '../env';

/** The storefront header every store page shares (logo, search, account, language, cart). */
export class StoreHeader {
  constructor(
    private readonly page: Page,
    private readonly lang: Language,
  ) {}

  get root(): Locator {
    return this.page.getByRole('banner');
  }

  get signInLink(): Locator {
    return this.root.getByRole('link', {
      name: message(this.lang, 'store.nav.signIn'),
      exact: true,
    });
  }

  accountButton(name: string): Locator {
    return this.root.getByRole('button', {
      name: message(this.lang, 'store.account.menu').replace('{name}', name),
    });
  }

  async expectSignedInAs(name: string): Promise<void> {
    await expect(this.accountButton(name)).toBeVisible();
    await expect(this.signInLink).toHaveCount(0);
  }

  async openAccountMenu(name: string): Promise<void> {
    await this.accountButton(name).click();
    await expect(this.accountButton(name)).toHaveAttribute('aria-expanded', 'true');
  }

  async signOut(name: string): Promise<void> {
    await this.openAccountMenu(name);
    await this.root
      .getByRole('button', { name: message(this.lang, 'store.account.signOut') })
      .click();
    await expect(this.signInLink).toBeVisible();
  }

  /** The number on the cart badge. */
  get cartCount(): Locator {
    return this.root.getByTestId('cart-count');
  }

  async search(query: string): Promise<void> {
    const box = this.root.getByRole('search');
    await box.getByLabel(message(this.lang, 'store.search.label')).fill(query);
    await box.getByRole('button', { name: message(this.lang, 'store.search.submit') }).click();
  }
}
