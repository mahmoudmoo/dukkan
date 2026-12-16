import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, shopperUser } from '@/test/fixtures';
import { installFakeGoogle } from '@/test/google';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { SignUpForm } from './sign-up-form';

const replace = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

beforeEach(() => {
  replace.mockClear();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('SignUpForm (%s)', (locale, messages) => {
  const t = messages.auth;

  function setup(next = '/') {
    renderWithIntl(<SignUpForm next={next} />, locale);
    return userEvent.setup();
  }

  async function fill(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
    email: string,
    password: string,
  ) {
    if (name) await user.type(screen.getByLabelText(t.signUp.name), name);
    if (email) await user.type(screen.getByLabelText(t.signUp.email), email);
    if (password) await user.type(screen.getByLabelText(t.signUp.password), password);
    await user.click(screen.getByRole('button', { name: t.signUp.submit }));
  }

  it('shows the password rule as a hint', () => {
    setup();
    expect(screen.getByText(t.signUp.passwordHint)).toBeInTheDocument();
    expect(screen.getByLabelText(t.signUp.password)).toHaveAttribute('type', 'password');
  });

  it('shows validation errors and sends nothing for a bad form', async () => {
    const user = setup();
    let called = false;
    server.use(
      http.post(api('/auth/signup'), () => {
        called = true;
        return HttpResponse.json({ user: shopperUser });
      }),
    );
    await fill(user, 'M', 'not-an-email', 'short');
    expect(await screen.findByText(t.errors.nameTooShort)).toBeInTheDocument();
    expect(screen.getByText(t.errors.emailInvalid)).toBeInTheDocument();
    expect(screen.getByText(t.errors.passwordTooShort)).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('creates the account and continues to next', async () => {
    const user = setup('/orders');
    let body: unknown;
    server.use(
      http.post(api('/auth/signup'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: shopperUser }, { status: 201 });
      }),
    );
    await fill(user, 'Mona Shopper', 'Mona@Dukkan.test', 'long-enough-pass');
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/orders');
    });
    expect(body).toEqual({
      name: 'Mona Shopper',
      email: 'mona@dukkan.test',
      password: 'long-enough-pass',
    });
  });

  it.each([
    [409, 'EMAIL_TAKEN', t.errors.EMAIL_TAKEN],
    [429, 'RATE_LIMITED', t.errors.RATE_LIMITED],
    [502, 'BAD_GATEWAY', t.errors.generic],
  ])('maps a %s %s answer to its localized message', async (status, code, message) => {
    const user = setup();
    server.use(
      http.post(api('/auth/signup'), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r' } }, { status }),
      ),
    );
    await fill(user, 'Mona Shopper', 'mona@dukkan.test', 'long-enough-pass');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps next on the link to the sign-in page', () => {
    setup('/admin');
    expect(screen.getByRole('link', { name: t.signUp.signIn })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Fadmin',
    );
  });

  it('links to a plain sign-in page when there is nowhere to return to', () => {
    setup('/');
    expect(screen.getByRole('link', { name: t.signUp.signIn })).toHaveAttribute('href', '/sign-in');
  });
});

describe('SignUpForm with Google', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '1-web.apps.googleusercontent.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  it('signs up with Google and clears an earlier email error', async () => {
    const google = installFakeGoogle();
    renderWithIntl(<SignUpForm next="/" />, 'en');
    await waitFor(() => {
      expect(google.id.renderButton).toHaveBeenCalled();
    });
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/signup'), () =>
        HttpResponse.json(
          { error: { code: 'EMAIL_TAKEN', message: 'x', requestId: 'r' } },
          { status: 409 },
        ),
      ),
      http.post(api('/auth/google'), () => HttpResponse.json({ user: shopperUser })),
    );
    await user.type(screen.getByLabelText(en.auth.signUp.name), 'Mona Shopper');
    await user.type(screen.getByLabelText(en.auth.signUp.email), 'mona@dukkan.test');
    await user.type(screen.getByLabelText(en.auth.signUp.password), 'long-enough-pass');
    await user.click(screen.getByRole('button', { name: en.auth.signUp.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(en.auth.errors.EMAIL_TAKEN);

    google.signIn('google.id.token');

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
