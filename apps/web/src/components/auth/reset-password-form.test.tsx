import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { ResetPasswordForm } from './reset-password-form';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const TOKEN = 'a'.repeat(43);

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ResetPasswordForm (%s)', (locale, messages) => {
  const t = messages.auth;

  function setup() {
    renderWithIntl(<ResetPasswordForm token={TOKEN} />, locale);
    return userEvent.setup();
  }

  it('sends the token with the new password, then points to sign-in', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/auth/password-reset/confirm'), async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText(t.reset.password), 'brand-new-password');
    await user.type(screen.getByLabelText(t.reset.confirm), 'brand-new-password');
    await user.click(screen.getByRole('button', { name: t.reset.submit }));

    expect(await screen.findByText(t.reset.doneTitle)).toBeInTheDocument();
    expect(sent).toEqual({ token: TOKEN, password: 'brand-new-password' });
    expect(screen.getByRole('link', { name: t.reset.signIn })).toHaveAttribute('href', '/sign-in');
  });

  it('refuses two passwords that differ, and a short one, before calling the API', async () => {
    let called = false;
    server.use(
      http.post(api('/auth/password-reset/confirm'), () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = setup();

    await user.type(screen.getByLabelText(t.reset.password), 'brand-new-password');
    await user.type(screen.getByLabelText(t.reset.confirm), 'another-password');
    await user.click(screen.getByRole('button', { name: t.reset.submit }));
    expect(await screen.findByText(t.errors.passwordsDoNotMatch)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(t.reset.password));
    await user.type(screen.getByLabelText(t.reset.password), 'short');
    await user.click(screen.getByRole('button', { name: t.reset.submit }));
    expect(await screen.findByText(t.errors.passwordTooShort)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('offers a new link when this one expired or was used', async () => {
    server.use(
      http.post(api('/auth/password-reset/confirm'), () =>
        HttpResponse.json(
          { error: { code: 'RESET_TOKEN_INVALID', message: 'Expired', requestId: 'r1' } },
          { status: 400 },
        ),
      ),
    );
    const user = setup();

    await user.type(screen.getByLabelText(t.reset.password), 'brand-new-password');
    await user.type(screen.getByLabelText(t.reset.confirm), 'brand-new-password');
    await user.click(screen.getByRole('button', { name: t.reset.submit }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.RESET_TOKEN_INVALID);
    expect(screen.getByRole('link', { name: t.reset.requestNew })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});
