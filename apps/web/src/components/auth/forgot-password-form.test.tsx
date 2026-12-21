import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { ForgotPasswordForm } from './forgot-password-form';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ForgotPasswordForm (%s)', (locale, messages) => {
  const t = messages.auth;

  it('sends the email with the page locale and shows the same answer for any address', async () => {
    let sent: unknown;
    server.use(
      http.post(api('/auth/password-reset'), async ({ request }) => {
        sent = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithIntl(<ForgotPasswordForm />, locale);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.forgot.email), 'Mona@Dukkan.test');
    await user.click(screen.getByRole('button', { name: t.forgot.submit }));

    expect(await screen.findByText(t.forgot.sentTitle)).toBeInTheDocument();
    expect(sent).toEqual({ email: 'mona@dukkan.test', locale });
    expect(screen.getByText(/mona@dukkan\.test/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.forgot.backToSignIn })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });

  it('checks the email before sending anything', async () => {
    let called = false;
    server.use(
      http.post(api('/auth/password-reset'), () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithIntl(<ForgotPasswordForm />, locale);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.forgot.email), 'not-an-email');
    await user.click(screen.getByRole('button', { name: t.forgot.submit }));

    expect(await screen.findByText(t.errors.emailInvalid)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('explains a rate limit', async () => {
    server.use(
      http.post(api('/auth/password-reset'), () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'Too many', requestId: 'r1' } },
          { status: 429 },
        ),
      ),
    );
    renderWithIntl(<ForgotPasswordForm />, locale);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.forgot.email), 'mona@dukkan.test');
    await user.click(screen.getByRole('button', { name: t.forgot.submit }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.RATE_LIMITED);
  });
});
