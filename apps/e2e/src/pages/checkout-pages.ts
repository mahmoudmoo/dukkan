import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The approved and the always-declined test cards (`TEST_CARDS` in `@dukkan/shared`). */
export const TEST_CARD = { approved: '4242 4242 4242 4242', declined: '4000 0000 0000 0002' };

/** `/[locale]/checkout`: delivery details, the test card and "Place order". */
export class CheckoutPage extends BasePage {
  protected override readonly path = '/checkout';

  private field(key: string): Locator {
    return this.page.getByRole('textbox', { name: message(this.lang, `checkout.${key}`) });
  }

  async fill(card: string = TEST_CARD.approved): Promise<void> {
    await this.field('fullName').fill('Checkout E2E');
    await this.field('phone').fill('01012345678');
    await this.page
      .getByRole('combobox', { name: message(this.lang, 'checkout.city') })
      .selectOption({ label: this.lang === 'ar' ? 'القاهرة' : 'Cairo' });
    await this.field('address').fill('12 Nile Street, flat 4');
    await this.field('cardNumber').fill(card);
    await this.field('expiry').fill('12/30');
    await this.field('cvc').fill('123');
  }

  get placeOrder(): Locator {
    return this.page.getByRole('button', { name: message(this.lang, 'checkout.placeOrder') });
  }

  get summary(): Locator {
    return this.page.getByRole('complementary', { name: message(this.lang, 'checkout.summary') });
  }

  /** The page's own banner (Next.js renders a route announcer with `role="alert"` outside main). */
  async expectBanner(key: string): Promise<void> {
    await expect(this.page.getByRole('main').getByRole('alert')).toContainText(
      message(this.lang, `checkout.errors.${key}`),
    );
  }
}

/** `/[locale]/orders`: the shopper's orders, newest first. */
export class OrdersPage extends BasePage {
  protected override readonly path = '/orders';

  get rows(): Locator {
    return this.page
      .getByRole('list', { name: message(this.lang, 'orders.list') })
      .getByRole('listitem');
  }

  get emptyState(): Locator {
    return this.page.getByText(message(this.lang, 'orders.empty'));
  }
}
