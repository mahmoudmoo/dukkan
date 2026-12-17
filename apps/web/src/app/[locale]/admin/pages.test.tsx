import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { messagesFor, type TestLocale } from '@/test/server-intl';

import AdminOrdersPage, { generateMetadata as ordersMetadata } from './orders/page';
import AdminOverviewPage, { generateMetadata as overviewMetadata } from './page';

import type { ReactElement } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/components/admin/overview/overview-view', () => ({
  OverviewView: () => <p data-testid="overview" />,
}));
vi.mock('@/components/admin/orders/orders-view', () => ({
  OrdersView: ({ initialOpenId }: { initialOpenId?: string }) => (
    <p data-testid="orders">{initialOpenId ?? 'none'}</p>
  ),
}));

const ORDER_ID = 'clorder00000000000000001';

function show(element: ReactElement, locale: TestLocale) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe.each(['en', 'ar'] as const)('admin overview and orders pages (%s)', (locale) => {
  const t = messagesFor(locale).admin;
  const params = Promise.resolve({ locale });

  it('shows the overview, titled', async () => {
    show(await AdminOverviewPage({ params }), locale);
    expect(screen.getByTestId('overview')).toBeInTheDocument();
    await expect(overviewMetadata({ params })).resolves.toEqual({ title: t.overview.metaTitle });
  });

  it('shows the orders, titled, opening the order the overview linked to', async () => {
    show(
      await AdminOrdersPage({ params, searchParams: Promise.resolve({ open: ORDER_ID }) }),
      locale,
    );
    expect(screen.getByTestId('orders')).toHaveTextContent(ORDER_ID);
    await expect(ordersMetadata({ params, searchParams: Promise.resolve({}) })).resolves.toEqual({
      title: t.orders.metaTitle,
    });
  });

  it('ignores an `open` value that is not an order id', async () => {
    show(
      await AdminOrdersPage({ params, searchParams: Promise.resolve({ open: ['a', 'b'] }) }),
      locale,
    );
    expect(screen.getByTestId('orders')).toHaveTextContent('none');
  });
});

describe('admin pages with an unknown locale', () => {
  const params = Promise.resolve({ locale: 'fr' });
  const searchParams = Promise.resolve({});

  it('answer 404 and have no metadata', async () => {
    await expect(AdminOverviewPage({ params })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(AdminOrdersPage({ params, searchParams })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(overviewMetadata({ params })).resolves.toEqual({});
    await expect(ordersMetadata({ params, searchParams })).resolves.toEqual({});
  });
});
