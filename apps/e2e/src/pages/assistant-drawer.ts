import { expect, type Locator, type Page } from '@playwright/test';

import { message } from '../support/messages';

import type { Language } from '../env';

/** The assistant: the floating button on every store page and the chat drawer it opens. */
export class AssistantDrawer {
  constructor(
    private readonly page: Page,
    private readonly lang: Language,
  ) {}

  private text(key: string): string {
    return message(this.lang, `assistant.${key}`);
  }

  get launcher(): Locator {
    return this.page.getByRole('button', { name: this.text('launcher'), exact: true });
  }

  get root(): Locator {
    return this.page.getByRole('dialog', { name: this.text('title') });
  }

  get log(): Locator {
    return this.root.getByRole('log');
  }

  /** The product cards the assistant showed, as links to their pages. */
  get productCards(): Locator {
    return this.log.getByRole('listitem').getByRole('link');
  }

  /** The newest yellow "Add … to your cart?" card. */
  get confirmCard(): Locator {
    return this.log.getByRole('group', { name: this.text('pendingLabel') }).last();
  }

  async open(): Promise<void> {
    await this.launcher.click();
    await expect(this.root).toBeVisible();
    await expect(this.root.getByRole('textbox', { name: this.text('messageLabel') })).toBeFocused();
  }

  async chip(key: 'gym' | 'coffee' | 'winter'): Promise<void> {
    await this.root.getByRole('button', { name: this.text(`chips.${key}`) }).click();
  }

  async ask(text: string): Promise<void> {
    await this.root.getByRole('textbox', { name: this.text('messageLabel') }).fill(text);
    await this.root.getByRole('button', { name: this.text('send') }).click();
  }

  async answer(yes: boolean): Promise<void> {
    await this.confirmCard.getByRole('button', { name: this.text(yes ? 'yes' : 'no') }).click();
    await expect(this.confirmCard).toContainText(this.text(yes ? 'saidYes' : 'saidNo'));
  }
}
