import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { AdminSectionPage } from './admin-section-page';

/** `/[locale]/admin`: today's KPIs and the five most recent orders. */
export class AdminOverviewPage extends AdminSectionPage {
  protected override readonly path = '/admin';

  private t(key: string, number = ''): string {
    return message(this.lang, `admin.overview.${key}`).replace('{number}', number);
  }

  get kpis(): Locator {
    return this.page.getByRole('list', { name: this.t('kpisLabel') });
  }

  kpi(id: 'sales' | 'orders' | 'lowStock' | 'assistant' | 'searches'): Locator {
    return this.page.getByTestId(`kpi-${id}`);
  }

  /** The link on a recent order's row, which opens it on the orders page. */
  recentOrder(number: string): Locator {
    return this.page.getByRole('link', { name: this.t('openOrder', number), exact: true });
  }
}

/** `/[locale]/admin/orders`: every order, filtered by status, moved along from its row. */
export class AdminOrdersPage extends AdminSectionPage {
  protected override readonly path = '/admin/orders';

  private t(key: string, number = ''): string {
    return message(this.lang, `admin.orders.${key}`).replace('{number}', number);
  }

  get table(): Locator {
    return this.page.getByRole('region', { name: this.t('tableLabel'), exact: true });
  }

  row(number: string): Locator {
    return this.page.locator(`[data-testid="admin-order-row"][data-number="${number}"]`);
  }

  /** The order's toggle reads "Hide the details" while its details are open. */
  async expectDetailsOpen(number: string): Promise<void> {
    await expect(
      this.page.getByRole('button', { name: this.t('hideDetails', number), exact: true }),
    ).toHaveAttribute('aria-expanded', 'true');
    // The details' own heading; the sidebar has a "Products" link with the same words.
    await expect(
      this.table.getByRole('heading', { level: 3, name: this.t('products'), exact: true }),
    ).toBeVisible();
  }

  markShipped(number: string): Locator {
    return this.page.getByRole('button', {
      name: this.t('markShippedLabel', number),
      exact: true,
    });
  }

  markDelivered(number: string): Locator {
    return this.page.getByRole('button', {
      name: this.t('markDeliveredLabel', number),
      exact: true,
    });
  }

  async expectStatus(number: string, status: 'NEW' | 'SHIPPED' | 'DELIVERED'): Promise<void> {
    await expect(this.row(number)).toContainText(message(this.lang, `orders.status.${status}`));
  }

  async expectToast(key: 'markedShipped' | 'markedDelivered', number: string): Promise<void> {
    await expect(this.page.getByText(this.t(key, number))).toBeVisible();
  }
}
