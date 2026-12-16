import { expect } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** `/[locale]/admin`: the admin shell (sidebar) around the overview placeholder. */
export class AdminPage extends BasePage {
  protected override readonly path = '/admin';

  async expectShell(): Promise<void> {
    const sidebar = this.page.getByRole('navigation', {
      name: message(this.lang, 'admin.navLabel'),
    });
    await expect(sidebar).toBeVisible();
    await expect(
      sidebar.getByRole('link', { name: message(this.lang, 'admin.nav.overview') }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'admin.overview.title'),
    );
  }

  async openSection(section: 'products' | 'orders'): Promise<void> {
    const sidebar = this.page.getByRole('navigation', {
      name: message(this.lang, 'admin.navLabel'),
    });
    await sidebar.getByRole('link', { name: message(this.lang, `admin.nav.${section}`) }).click();
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, `admin.${section}.title`),
    );
  }
}
