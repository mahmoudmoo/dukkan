/// <reference lib="dom" />
/// <reference lib="dom.iterable" />

import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** Product fields the admin form fills; numbers as typed. */
export interface ProductDraft {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  /** Category name in the journey's language, as the select lists it. */
  category: string;
  price: string;
  stock: string;
}

/** A 1×1 PNG: the smallest file the upload's type sniffing accepts as an image. */
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** `/[locale]/admin/products` and its new / edit form (prototype `a-products`, `a-edit`). */
export class AdminProductsPage extends BasePage {
  protected override readonly path = '/admin/products';

  private t(key: string): string {
    return message(this.lang, `admin.products.${key}`);
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get table(): Locator {
    return this.page.getByRole('region', { name: this.t('tableLabel') });
  }

  row(name: string): Locator {
    return this.page.getByTestId('admin-product-row').filter({ hasText: name });
  }

  indexStatus(name: string): Locator {
    return this.row(name).getByTestId('index-status');
  }

  async search(query: string): Promise<void> {
    await this.page.getByRole('searchbox', { name: this.t('searchLabel') }).fill(query);
    await this.page.getByRole('button', { name: this.t('searchSubmit') }).click();
  }

  /**
   * A form control by its accessible name. Not `getByLabel`: that matches the label's text,
   * which ends with the visual required mark; the accessible name leaves the hidden mark out.
   */
  private field(key: string): Locator {
    return this.page.getByRole(key === 'category' ? 'combobox' : 'textbox', {
      name: this.t(`form.${key}`),
      exact: true,
    });
  }

  /** Nothing sticks out sideways: on a phone that would zoom the page out and hide controls. */
  async expectNoSidewaysOverflow(): Promise<void> {
    const layout = await this.page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (element: Element): boolean => {
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          const overflow = getComputedStyle(parent).overflowX;
          if (
            overflow !== 'visible' &&
            parent !== document.body &&
            parent !== document.documentElement
          )
            return true;
        }
        return false;
      };
      const outside = [...document.body.querySelectorAll('*')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && (box.left < -1 || box.right > width + 1) && !clipped(element);
        })
        .slice(0, 5)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const label = `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`;
          return `${label.slice(0, 120)} [${String(Math.round(box.left))}, ${String(Math.round(box.right))}]`;
        });
      return { width, scrollWidth: document.documentElement.scrollWidth, outside };
    });
    expect(layout.scrollWidth, layout.outside.join('\n')).toBeLessThanOrEqual(layout.width);
  }

  async openNew(): Promise<void> {
    await this.page.getByRole('link', { name: this.t('addProduct') }).click();
    await expect(this.heading).toHaveText(this.t('form.newTitle'));
  }

  async fill(draft: ProductDraft): Promise<void> {
    await this.field('nameAr').fill(draft.nameAr);
    await this.field('nameEn').fill(draft.nameEn);
    await this.field('descAr').fill(draft.descriptionAr);
    await this.field('descEn').fill(draft.descriptionEn);
    await this.field('category').selectOption({ label: draft.category });
    await this.field('priceEgp').fill(draft.price);
    await this.field('stock').fill(draft.stock);
  }

  async uploadImage(): Promise<void> {
    const uploaded = this.page.waitForResponse(
      (response) =>
        response.url().endsWith('/admin/uploads/product-image') &&
        response.request().method() === 'POST',
    );
    await this.page
      .locator('input[type="file"]')
      .setInputFiles({ name: 'kettle.png', mimeType: 'image/png', buffer: PIXEL_PNG });
    expect((await uploaded).status()).toBe(201);
    await expect(this.page.getByRole('img', { name: this.t('form.imagePreview') })).toBeVisible();
    await expect(this.page.getByRole('button', { name: this.t('form.save') })).toBeEnabled();
  }

  async setPrice(price: string): Promise<void> {
    await this.field('priceEgp').fill(price);
  }

  /** Saves, then expects the list with the "re-indexing" toast. */
  async save(): Promise<void> {
    await this.page.getByRole('button', { name: this.t('form.save') }).click();
    await expect(this.heading).toHaveText(this.t('title'));
    await expect(this.page.getByText(this.t('form.saved'))).toBeVisible();
  }

  async edit(name: string): Promise<void> {
    await this.row(name)
      .getByRole('link', { name: this.t('editLabel').replace('{name}', name) })
      .click();
    await expect(this.heading).toHaveText(this.t('form.editTitle'));
    await expect(this.field('nameEn')).not.toHaveValue('');
  }

  async setActive(name: string, active: boolean): Promise<void> {
    const toggle = this.row(name).getByRole('switch', {
      name: this.t('activeLabel').replace('{name}', name),
    });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', String(active));
    // The toast comes once the store has dropped its cached catalog.
    const toast = this.t(active ? 'shown' : 'hidden').replace('{name}', name);
    await expect(this.page.getByText(toast)).toBeVisible();
  }

  /** Waits for the row's chip to go from "Indexing…" to "Indexed" (the table polls every 3 s). */
  async expectIndexed(name: string): Promise<void> {
    await expect(this.indexStatus(name)).toHaveText(this.t('status.indexed'), {
      timeout: 30_000,
    });
  }
}
