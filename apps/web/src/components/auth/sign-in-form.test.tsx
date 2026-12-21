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
import { SignInForm } from './sign-in-form';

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
] as const)('SignInForm (%s)', (locale, messages) => {
  const t = messages.auth;

  function setup(next = '/') {
    renderWithIntl(<SignInForm next={next} />, locale);
    return userEvent.setup();
  }

  it('renders the fields and hides Google sign-in when it is not configured', () => {
    setup();
    expect(screen.getByLabelText(t.signIn.email)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(t.signIn.password)).toHaveAttribute('type', 'password');
    expect(screen.queryByTestId('google-button')).not.toBeInTheDocument();
    expect(screen.queryByText(t.or)).not.toBeInTheDocument();
  });

  it('links to the forgot-password page', () => {
    setup();
    expect(screen.getByRole('link', { name: t.signIn.forgotPassword })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('shows validation errors and sends nothing for an empty form', async () => {
    const user = setup();
    let called = false;
    server.use(
      http.post(api('/auth/login'), () => {
        called = true;
        return HttpResponse.json({ user: shopperUser });
      }),
    );
    await user.click(screen.getByRole('button', { name: t.signIn.submit }));
    expect(await screen.findByText(t.errors.emailInvalid)).toBeInTheDocument();
    expect(screen.getByText(t.errors.passwordRequired)).toBeInTheDocument();
    expect(screen.getByLabelText(t.signIn.email)).toHaveAttribute('aria-invalid', 'true');
    expect(called).toBe(false);
  });

  it('signs in with a normalized email and continues to next', async () => {
    const user = setup('/admin/orders');
    let body: unknown;
    server.use(
      http.post(api('/auth/login'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: shopperUser });
      }),
    );
    await user.type(screen.getByLabelText(t.signIn.email), '  Shopper@Dukkan.test ');
    await user.type(screen.getByLabelText(t.signIn.password), 'secret-pass');
    await user.click(screen.getByRole('button', { name: t.signIn.submit }));
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/admin/orders');
    });
    expect(body).toEqual({ email: 'shopper@dukkan.test', password: 'secret-pass' });
  });

  it('shows a busy button while the request is in flight', async () => {
    const user = setup();
    let release: () => void = () => undefined;
    server.use(
      http.post(api('/auth/login'), async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ user: shopperUser });
      }),
    );
    await user.type(screen.getByLabelText(t.signIn.email), 'a@b.co');
    await user.type(screen.getByLabelText(t.signIn.password), 'x');
    await user.click(screen.getByRole('button', { name: t.signIn.submit }));
    const busy = await screen.findByRole('button', { name: t.signIn.submitting });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    release();
  });

  it.each([
    [401, 'INVALID_CREDENTIALS', t.errors.INVALID_CREDENTIALS],
    [429, 'RATE_LIMITED', t.errors.RATE_LIMITED],
    [500, 'INTERNAL_ERROR', t.errors.generic],
  ])('maps a %s %s answer to its localized message', async (status, code, message) => {
    const user = setup();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r' } }, { status }),
      ),
    );
    await user.type(screen.getByLabelText(t.signIn.email), 'a@b.co');
    await user.type(screen.getByLabelText(t.signIn.password), 'wrong');
    await user.click(screen.getByRole('button', { name: t.signIn.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps next on the link to the sign-up page', () => {
    setup('/admin');
    expect(screen.getByRole('link', { name: t.signIn.createAccount })).toHaveAttribute(
      'href',
      '/sign-up?next=%2Fadmin',
    );
  });

  it('links to a plain sign-up page when there is nowhere to return to', () => {
    setup('/');
    expect(screen.getByRole('link', { name: t.signIn.createAccount })).toHaveAttribute(
      'href',
      '/sign-up',
    );
  });

  it('moves a visitor who is already signed in straight on', async () => {
    server.use(http.get(api('/me'), () => HttpResponse.json(shopperUser)));
    setup('/orders');
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/orders');
    });
  });
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('SignInForm with Google (%s)', (locale, messages) => {
  const t = messages.auth;
  const ID_TOKEN = 'google.id.token';

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '1-web.apps.googleusercontent.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  async function setup() {
    const google = installFakeGoogle();
    renderWithIntl(<SignInForm next="/" />, locale);
    await waitFor(() => {
      expect(google.id.renderButton).toHaveBeenCalled();
    });
    return google;
  }

  it("shows Google's button above an 'or' divider", async () => {
    await setup();
    expect(screen.getByTestId('google-button')).toContainElement(
      screen.getByRole('button', { name: 'Google' }),
    );
    expect(screen.getByText(t.or)).toBeInTheDocument();
  });

  it('sends the ID token and continues', async () => {
    const google = await setup();
    let body: unknown;
    let release: () => void = () => undefined;
    server.use(
      http.post(api('/auth/google'), async ({ request }) => {
        body = await request.json();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ user: shopperUser });
      }),
    );
    google.signIn(ID_TOKEN);
    expect(await screen.findByText(t.google.signingIn)).toBeInTheDocument();
    release();
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
    expect(body).toEqual({ idToken: ID_TOKEN });
  });

  it.each([
    [401, 'GOOGLE_TOKEN_INVALID', t.errors.GOOGLE_TOKEN_INVALID],
    [403, 'GOOGLE_EMAIL_UNVERIFIED', t.errors.GOOGLE_EMAIL_UNVERIFIED],
    [503, 'GOOGLE_SIGN_IN_DISABLED', t.errors.GOOGLE_SIGN_IN_DISABLED],
  ])('maps a %s %s answer to its localized message', async (status, code, message) => {
    const google = await setup();
    server.use(
      http.post(api('/auth/google'), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r' } }, { status }),
      ),
    );
    google.signIn(ID_TOKEN);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });
});
