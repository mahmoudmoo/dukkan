import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser, api, cartLine, cartWith, shopperUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CATEGORY_KEYS, StoreHeader } from './store-header';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
let pathname = '/c/sports';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => router,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('page=2') }));

const signedInAs = (user: object) => {
  server.use(http.get(api('/me'), () => HttpResponse.json(user)));
};

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
  router.refresh.mockClear();
  pathname = '/c/sports';
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('StoreHeader (%s)', (locale, messages) => {
  const t = messages.store;

  it('shows the promo, the logo, the category bar and an empty cart', async () => {
    renderWithIntl(<StoreHeader />, locale);
    expect(screen.getByText(t.promo)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.homeLink })).toHaveAttribute('href', '/');
    const categories = screen.getByRole('navigation', { name: t.nav.categories });
    for (const key of CATEGORY_KEYS) {
      // eslint-disable-next-line security/detect-object-injection -- key comes from our own constant
      expect(within(categories).getByRole('link', { name: t.categories[key] })).toHaveAttribute(
        'href',
        `/c/${key}`,
      );
    }
    expect(within(categories).getByRole('link', { name: t.nav.allProducts })).toHaveAttribute(
      'href',
      '/search',
    );
    expect(screen.getByTestId('cart-count')).toHaveTextContent('0');
    expect(
      screen.getByRole('link', { name: (name) => name.startsWith(t.nav.cart) }),
    ).toHaveAttribute('href', '/cart');
    expect(screen.getByRole('link', { name: t.nav.orders })).toHaveAttribute('href', '/orders');
    await screen.findByRole('link', { name: t.nav.signIn });
  });

  it('shows the live cart count from the API', async () => {
    server.use(
      http.get(api('/cart'), () => HttpResponse.json(cartWith([cartLine({ quantity: 3 })]))),
    );
    renderWithIntl(<StoreHeader />, locale);
    await waitFor(() => {
      expect(screen.getByTestId('cart-count')).toHaveTextContent('3');
    });
  });

  it('offers sign-in that returns to the current page for a visitor', async () => {
    renderWithIntl(<StoreHeader />, locale);
    expect(screen.getByRole('status')).toHaveTextContent(t.account.loading);
    expect(await screen.findByRole('link', { name: t.nav.signIn })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Fc%2Fsports',
    );
  });

  it('shows the user menu with sign-out for a shopper, without the admin link', async () => {
    signedInAs(shopperUser);
    renderWithIntl(<StoreHeader />, locale);
    const trigger = await screen.findByRole('button', {
      name: t.account.menu.replace('{name}', shopperUser.name),
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: t.nav.signIn })).not.toBeInTheDocument();
    await userEvent.setup().click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: t.account.signOut })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t.account.admin })).not.toBeInTheDocument();
  });

  it('links an admin to the dashboard', async () => {
    signedInAs(adminUser);
    renderWithIntl(<StoreHeader />, locale);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: t.account.menu.replace('{name}', adminUser.name) }),
    );
    const admin = screen.getByRole('link', { name: t.account.admin });
    expect(admin).toHaveAttribute('href', '/admin');
    await user.click(admin);
    expect(screen.queryByRole('link', { name: t.account.admin })).not.toBeInTheDocument();
  });

  it('signs out, then shows sign-in again and refreshes the page', async () => {
    signedInAs(shopperUser);
    let loggedOut = false;
    server.use(
      http.post(api('/auth/logout'), () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithIntl(<StoreHeader />, locale);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: t.account.menu.replace('{name}', shopperUser.name),
      }),
    );
    await user.click(screen.getByRole('button', { name: t.account.signOut }));
    expect(await screen.findByRole('link', { name: t.nav.signIn })).toBeInTheDocument();
    expect(loggedOut).toBe(true);
    expect(router.refresh).toHaveBeenCalled();
  });

  it('offers a retry when the account check fails', async () => {
    server.use(http.get(api('/me'), () => new HttpResponse(null, { status: 500 })));
    renderWithIntl(<StoreHeader />, locale);
    const retry = await screen.findByRole('button', { name: t.account.retry });
    signedInAs(shopperUser);
    await userEvent.setup().click(retry);
    expect(
      await screen.findByRole('button', {
        name: t.account.menu.replace('{name}', shopperUser.name),
      }),
    ).toBeInTheDocument();
  });

  it('switches language and keeps the path and query', async () => {
    renderWithIntl(<StoreHeader />, locale);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: locale === 'en' ? 'عربي' : 'English' }));
    expect(router.replace).toHaveBeenCalledWith('/c/sports?page=2', {
      locale: locale === 'en' ? 'ar' : 'en',
    });
  });

  it('searches for the trimmed query', async () => {
    renderWithIntl(<StoreHeader />, locale);
    const user = userEvent.setup();
    const search = screen.getByRole('search');
    expect(search).toHaveAttribute('action', `/${locale}/search`);
    await user.type(within(search).getByLabelText(t.search.label), '  running shoes ');
    await user.click(within(search).getByRole('button', { name: t.search.submit }));
    expect(router.push).toHaveBeenCalledWith('/search?q=running%20shoes');
  });

  it('opens all products for an empty search', async () => {
    renderWithIntl(<StoreHeader />, locale);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: t.search.submit }));
    expect(router.push).toHaveBeenCalledWith('/search');
  });
});

describe('StoreHeader user menu', () => {
  it('closes on Escape (focus back on the trigger) and on a click outside', async () => {
    signedInAs(shopperUser);
    renderWithIntl(
      <>
        <StoreHeader />
        <p>outside</p>
      </>,
      'en',
    );
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', {
      name: en.store.account.menu.replace('{name}', shopperUser.name),
    });
    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(screen.getByText('outside'));
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
    await user.click(trigger);
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
