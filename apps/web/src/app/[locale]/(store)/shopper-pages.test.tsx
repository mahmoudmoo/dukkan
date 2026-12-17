import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { api, orderDetail, orderPage, shopperUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { messagesFor } from '@/test/server-intl';

import CheckoutPage, { generateMetadata as checkoutMetadata } from './checkout/page';
import OrderPlacedPage, { generateMetadata as placedMetadata } from './orders/[id]/placed/page';
import OrdersPage, { generateMetadata as ordersMetadata } from './orders/page';

import type { ReactNode } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/orders'));

const order = orderDetail();
const args = (locale: string) => ({ params: Promise.resolve({ locale }) });
const placedArgs = (locale: string, id = order.id) => ({ params: Promise.resolve({ locale, id }) });
const noindex = { index: false, follow: false };

function renderPage(locale: 'en' | 'ar', page: ReactNode) {
  server.use(
    http.get(api('/me'), () => HttpResponse.json(shopperUser)),
    http.get(api('/orders'), () => HttpResponse.json(orderPage([]))),
    http.get(api(`/orders/${order.id}`), () => HttpResponse.json(order)),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
        {page}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe.each(['en', 'ar'] as const)('shopper pages (%s)', (locale) => {
  const m = messagesFor(locale);

  it('checkout: titled, kept out of search, and shows the cart to a signed-in shopper', async () => {
    expect(await checkoutMetadata(args(locale))).toEqual({
      title: m.checkout.metaTitle,
      robots: noindex,
    });
    renderPage(locale, await CheckoutPage(args(locale)));
    expect(screen.getByRole('heading', { level: 1, name: m.checkout.title })).toBeInTheDocument();
    expect(await screen.findByText(m.checkout.emptyCart)).toBeInTheDocument();
  });

  it('My orders: titled, kept out of search, and lists the orders', async () => {
    expect(await ordersMetadata(args(locale))).toEqual({
      title: m.orders.metaTitle,
      robots: noindex,
    });
    renderPage(locale, await OrdersPage(args(locale)));
    expect(screen.getByRole('heading', { level: 1, name: m.orders.title })).toBeInTheDocument();
    expect(await screen.findByText(m.orders.empty)).toBeInTheDocument();
  });

  it('order placed: titled, kept out of search, and shows the order', async () => {
    expect(await placedMetadata(placedArgs(locale))).toEqual({
      title: m.orders.placed.metaTitle,
      robots: noindex,
    });
    renderPage(locale, await OrderPlacedPage(placedArgs(locale)));
    expect(await screen.findByText(order.number)).toBeInTheDocument();
  });
});

describe('shopper pages with a bad address', () => {
  it('have no metadata and are not found for an unknown locale', async () => {
    expect(await checkoutMetadata(args('fr'))).toEqual({});
    expect(await ordersMetadata(args('fr'))).toEqual({});
    expect(await placedMetadata(placedArgs('fr'))).toEqual({});
    await expect(CheckoutPage(args('fr'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(OrdersPage(args('fr'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(OrderPlacedPage(placedArgs('fr'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('do not look up an order id that cannot be one', async () => {
    await expect(OrderPlacedPage(placedArgs('en', '../admin'))).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
