import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { messagesFor } from '@/test/server-intl';

import CartPage, { generateMetadata } from './page';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/cart'));

const args = (locale: string) => ({ params: Promise.resolve({ locale }) });

describe.each([
  ['en', 'Your cart'],
  ['ar', 'سلة المشتريات'],
] as const)('cart page (%s)', (locale, title) => {
  it('titles the page, keeps it out of search, and loads the cart', async () => {
    expect(await generateMetadata(args(locale))).toEqual({
      title,
      robots: { index: false, follow: false },
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
          <ToastProvider>{await CartPage(args(locale))}</ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(await screen.findByText(messagesFor(locale).cart.empty)).toBeInTheDocument();
  });
});

describe('cart page with an unknown locale', () => {
  it('has no metadata and is not found', async () => {
    expect(await generateMetadata(args('fr'))).toEqual({});
    await expect(CartPage(args('fr'))).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
