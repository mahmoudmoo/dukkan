import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** `/[locale]/cart`: the cart's lines, the order summary and "Checkout". */
export class CartPage extends BasePage {
  protected override readonly path = '/cart';

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get lines(): Locator {
    return this.page
      .getByRole('list', { name: message(this.lang, 'cart.lines') })
      .getByRole('listitem');
  }

  /** The line of one product, found by its name. */
  line(name: string): Locator {
    return this.lines.filter({ has: this.page.getByRole('link', { name, exact: true }) });
  }

  /** The number the line's stepper shows. */
  quantity(name: string): Locator {
    return this.line(name)
      .getByRole('group', { name: message(this.lang, 'cart.quantityOf').replace('{name}', name) })
      .locator('output');
  }

  async increase(name: string): Promise<void> {
    await this.line(name)
      .getByRole('button', { name: message(this.lang, 'catalog.product.increase') })
      .click();
  }

  async remove(name: string): Promise<void> {
    await this.line(name)
      .getByRole('button', {
        name: message(this.lang, 'cart.removeItem').replace('{name}', name),
      })
      .click();
    await expect(this.line(name)).toHaveCount(0);
  }

  get summary(): Locator {
    return this.page.getByRole('complementary', { name: message(this.lang, 'cart.summary') });
  }

  get checkout(): Locator {
    return this.page.getByRole('link', { name: message(this.lang, 'cart.checkout'), exact: true });
  }

  get emptyState(): Locator {
    return this.page.getByText(message(this.lang, 'cart.empty'));
  }
}
