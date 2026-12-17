import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminOrderSummary, AdminOverview } from '@dukkan/shared';

import ar from '../../../../messages/ar.json';
import en from '../../../../messages/en.json';
import { OverviewView } from './overview-view';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/admin'));

function order(overrides: Partial<AdminOrderSummary> = {}): AdminOrderSummary {
  return {
    id: 'clorder00000000000000001',
    number: 'DK-1042',
    status: 'NEW',
    paymentStatus: 'PAID',
    totalEgp: 2198,
    itemCount: 2,
    createdAt: '2026-12-17T09:00:00.000Z',
    fullName: 'Mona Samy',
    city: 'Cairo',
    ...overrides,
  };
}

const overview: AdminOverview = {
  salesTodayEgp: 12450,
  ordersToday: 4,
  ordersNew: 2,
  productsLowStock: 3,
  assistantMessagesToday: 36,
  searchesToday: 1204,
  recentOrders: [
    order(),
    order({
      id: 'clorder00000000000000002',
      number: 'DK-1041',
      status: 'SHIPPED',
      fullName: 'Mahmoud Ahmed',
      totalEgp: 2149,
    }),
  ],
};

function serve(answer: () => Response) {
  let calls = 0;
  server.use(
    http.get(api('/admin/overview'), () => {
      calls += 1;
      return answer();
    }),
  );
  return () => calls;
}

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('OverviewView (%s)', (locale, messages) => {
  const t = messages.admin.overview;
  const status = messages.orders.status;

  it("shows today's KPIs in the prototype's cards and the newest orders", async () => {
    serve(() => HttpResponse.json(overview));
    renderWithIntl(<OverviewView />, locale);

    const kpis = await screen.findByRole('list', { name: t.kpisLabel });
    expect(within(kpis).getAllByRole('listitem')).toHaveLength(5);
    const sales = screen.getByTestId('kpi-sales');
    expect(sales).toHaveTextContent(t.salesToday);
    expect(sales).toHaveTextContent(locale === 'ar' ? '12,450 ج.م' : 'EGP 12,450');
    expect(sales).toHaveTextContent(t.salesTodayNote);
    expect(screen.getByTestId('kpi-orders')).toHaveTextContent(`${t.ordersToday}4`);
    expect(screen.getByTestId('kpi-orders')).toHaveTextContent(
      locale === 'ar' ? '2 لسه جداد' : '2 still new',
    );
    expect(screen.getByTestId('kpi-low-stock')).toHaveTextContent(`${t.lowStock}3`);
    expect(screen.getByTestId('kpi-low-stock')).toHaveTextContent(
      fill(t.lowStockNote, { threshold: 3 }),
    );
    expect(screen.getByTestId('kpi-assistant')).toHaveTextContent(`${t.assistantMessages}36`);
    expect(screen.getByTestId('kpi-searches')).toHaveTextContent(`${t.searchesToday}1,204`);
    // The prototype's value color, dark purple.
    expect(within(sales).getByText(/12,450/)).toHaveClass('text-[#24125F]');

    const table = screen.getByRole('region', { name: t.recentOrders });
    const rows = within(table).getAllByTestId('recent-order-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Mona Samy');
    expect(rows[0]).toHaveTextContent(status.NEW);
    expect(rows[1]).toHaveTextContent(status.SHIPPED);
    expect(
      screen.getByRole('link', { name: fill(t.openOrder, { number: 'DK-1042' }) }),
    ).toHaveAttribute('href', '/admin/orders?open=clorder00000000000000001');
    expect(screen.getByRole('link', { name: t.seeAll })).toHaveAttribute('href', '/admin/orders');
  });

  it('says when there are no orders yet, with every count at 0', async () => {
    serve(() =>
      HttpResponse.json({
        salesTodayEgp: 0,
        ordersToday: 0,
        ordersNew: 0,
        productsLowStock: 0,
        assistantMessagesToday: 0,
        searchesToday: 0,
        recentOrders: [],
      }),
    );
    renderWithIntl(<OverviewView />, locale);

    expect(await screen.findByText(t.noOrders)).toBeInTheDocument();
    expect(screen.getByTestId('kpi-orders')).toHaveTextContent(
      locale === 'ar' ? 'مفيش طلبات مستنية شحن' : 'None waiting to ship',
    );
    expect(screen.queryByRole('region', { name: t.recentOrders })).not.toBeInTheDocument();
  });

  it('shows a loading state, then offers a retry when the numbers fail to load', async () => {
    const calls = serve(() =>
      HttpResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r1' } },
        { status: 500 },
      ),
    );
    renderWithIntl(<OverviewView />, locale);
    expect(screen.getByTestId('overview-loading')).toBeInTheDocument();

    expect(await screen.findByText(t.loadError)).toBeInTheDocument();
    serve(() => HttpResponse.json(overview));
    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(await screen.findByTestId('kpi-sales')).toBeInTheDocument();
    expect(calls()).toBe(1);
  });
});
