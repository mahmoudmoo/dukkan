import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { messagesFor, type TestLocale } from '@/test/server-intl';

import SearchPage, { generateMetadata as searchMetadata } from './(store)/search/page';
import SignInPage, { generateMetadata as signInMetadata } from './(store)/sign-in/page';
import SignUpPage, { generateMetadata as signUpMetadata } from './(store)/sign-up/page';
import AdminOrdersPage, { generateMetadata as ordersMetadata } from './admin/orders/page';
import AdminOverviewPage, { generateMetadata as overviewMetadata } from './admin/page';
import AdminProductsPage, { generateMetadata as productsMetadata } from './admin/products/page';

import type { ReactElement } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/components/auth/sign-in-form', () => ({
  SignInForm: ({ next }: { next: string }) => <p data-testid="form">sign-in {next}</p>,
}));
vi.mock('@/components/auth/sign-up-form', () => ({
  SignUpForm: ({ next }: { next: string }) => <p data-testid="form">sign-up {next}</p>,
}));

const LOCALES = ['en', 'ar'] as const;
const params = (locale: string) => Promise.resolve({ locale });

function show(element: ReactElement, locale: TestLocale) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe.each(LOCALES)('search page (%s)', (locale) => {
  const t = messagesFor(locale).search;

  it('names the trimmed query', async () => {
    show(
      await SearchPage({
        params: params(locale),
        searchParams: Promise.resolve({ q: ['  gym gear ', 'ignored'] }),
      }),
      locale,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('gym gear');
    expect(screen.getByText(t.comingSoon)).toBeInTheDocument();
  });

  it('shows all products without a query', async () => {
    show(await SearchPage({ params: params(locale), searchParams: Promise.resolve({}) }), locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.allTitle);
  });

  it('is kept out of search engines', async () => {
    await expect(
      searchMetadata({ params: params(locale), searchParams: Promise.resolve({}) }),
    ).resolves.toEqual({ title: t.metaTitle, robots: { index: false, follow: true } });
  });
});

describe.each(LOCALES)('sign-in and sign-up pages (%s)', (locale) => {
  const t = messagesFor(locale).auth;

  it('hands the sign-in form a checked next path', async () => {
    show(
      await SignInPage({
        params: params(locale),
        searchParams: Promise.resolve({ next: '/en/admin/orders' }),
      }),
      locale,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.signIn.title);
    expect(screen.getByTestId('form')).toHaveTextContent('sign-in /admin/orders');
  });

  it('drops a next that leaves the site', async () => {
    show(
      await SignUpPage({
        params: params(locale),
        searchParams: Promise.resolve({ next: '//evil.example' }),
      }),
      locale,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.signUp.title);
    expect(screen.getByTestId('form')).toHaveTextContent('sign-up /');
  });

  it('ignores a repeated next', async () => {
    show(
      await SignInPage({
        params: params(locale),
        searchParams: Promise.resolve({ next: ['/admin', '/orders'] }),
      }),
      locale,
    );
    expect(screen.getByTestId('form')).toHaveTextContent('sign-in /');
  });

  it('keeps both pages out of search engines', async () => {
    const args = { params: params(locale), searchParams: Promise.resolve({}) };
    await expect(signInMetadata(args)).resolves.toEqual({
      title: t.signIn.metaTitle,
      robots: { index: false, follow: false },
    });
    await expect(signUpMetadata(args)).resolves.toEqual({
      title: t.signUp.metaTitle,
      robots: { index: false, follow: false },
    });
  });
});

describe.each(LOCALES)('admin placeholder pages (%s)', (locale) => {
  const t = messagesFor(locale).admin;

  it.each([
    ['overview', AdminOverviewPage, overviewMetadata, t.overview],
    ['products', AdminProductsPage, productsMetadata, t.products],
    ['orders', AdminOrdersPage, ordersMetadata, t.orders],
  ] as const)('renders %s with its title', async (_section, Page, metadata, copy) => {
    show(await Page({ params: params(locale) }), locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(copy.title);
    expect(screen.getByText(copy.comingSoon)).toBeInTheDocument();
    await expect(metadata({ params: params(locale) })).resolves.toEqual({
      title: copy.metaTitle,
    });
  });
});

describe('pages with an unknown locale', () => {
  const searchParams = Promise.resolve({});

  it.each([
    ['search', () => SearchPage({ params: params('fr'), searchParams })],
    ['sign-in', () => SignInPage({ params: params('fr'), searchParams })],
    ['sign-up', () => SignUpPage({ params: params('fr'), searchParams })],
    ['admin overview', () => AdminOverviewPage({ params: params('fr') })],
    ['admin products', () => AdminProductsPage({ params: params('fr') })],
    ['admin orders', () => AdminOrdersPage({ params: params('fr') })],
  ])('%s answers 404', async (_name, page) => {
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it.each([
    ['search', () => searchMetadata({ params: params('fr'), searchParams })],
    ['sign-in', () => signInMetadata({ params: params('fr'), searchParams })],
    ['sign-up', () => signUpMetadata({ params: params('fr'), searchParams })],
    ['admin overview', () => overviewMetadata({ params: params('fr') })],
    ['admin products', () => productsMetadata({ params: params('fr') })],
    ['admin orders', () => ordersMetadata({ params: params('fr') })],
  ])('%s has no metadata', async (_name, metadata) => {
    await expect(metadata()).resolves.toEqual({});
  });
});
