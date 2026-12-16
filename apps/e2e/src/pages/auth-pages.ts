import { expect } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** `/[locale]/sign-in`: email and password (Google's button only when a client id is set). */
export class SignInPage extends BasePage {
  protected override readonly path = '/sign-in';

  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'auth.signIn.title'),
    );
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.page.getByLabel(message(this.lang, 'auth.signIn.email')).fill(email);
    await this.page.getByLabel(message(this.lang, 'auth.signIn.password')).fill(password);
    await this.page
      .getByRole('button', { name: message(this.lang, 'auth.signIn.submit'), exact: true })
      .click();
  }

  /**
   * The form's error message. Scoped to `main` because Next.js renders its route announcer
   * (also `role="alert"`) outside it.
   */
  async expectError(text: string): Promise<void> {
    await expect(this.page.getByRole('main').getByRole('alert')).toHaveText(text);
  }

  async goToSignUp(): Promise<void> {
    await this.page
      .getByRole('link', { name: message(this.lang, 'auth.signIn.createAccount') })
      .click();
  }
}

/** `/[locale]/sign-up`: a new CUSTOMER account. */
export class SignUpPage extends BasePage {
  protected override readonly path = '/sign-up';

  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'auth.signUp.title'),
    );
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    await this.page.getByLabel(message(this.lang, 'auth.signUp.name')).fill(name);
    await this.page.getByLabel(message(this.lang, 'auth.signUp.email')).fill(email);
    await this.page.getByLabel(message(this.lang, 'auth.signUp.password')).fill(password);
    await this.page
      .getByRole('button', { name: message(this.lang, 'auth.signUp.submit'), exact: true })
      .click();
  }
}
