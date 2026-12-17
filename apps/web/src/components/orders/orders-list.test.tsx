import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, orderDetail, orderPage, orderSummary } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { OrderSummary } from '@dukkan/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { OrdersList } from './orders-list';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/orders'));

const newer = orderSummary();
const shipped = orderSummary({
  id: 'ordaaaaaaaaaaaaaaaaaaaa2',
  number: 'DK-100230',
  status: 'SHIPPED',
  itemCount: 1,
  totalEgp: 500,
  createdAt: '2026-12-10T08:00:00.000Z',
});
const delivered = orderSummary({
  id: 'ordaaaaaaaaaaaaaaaaaaaa3',
  number: 'DK-100229',
  status: 'DELIVERED',
});
const cancelled = orderSummary({
  id: 'ordaaaaaaaaaaaaaaaaaaaa4',
  number: 'DK-100228',
  status: 'CANCELLED',
});

/** Serves `pages[0]` as page 1, `pages[1]` as page 2, and so on. */
const serveOrders = (...pages: ReturnType<typeof orderPage>[]) => {
  const asked: number[] = [];
  server.use(
    http.get(api('/orders'), ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page'));
      asked.push(page);
      const answer = pages.at(page - 1);
      return answer ? HttpResponse.json(answer) : new HttpResponse(null, { status: 404 });
    }),
  );
  return asked;
};

describe.each([
  ['en', en, 'EGP 2,598', '2 items', '1 item', 'Placed on 2026-12-15'],
  ['ar', ar, '2,598 ج.م', 'منتجين', 'منتج واحد', 'اتطلب يوم 2026-12-15'],
] as const)('OrdersList (%s)', (locale, messages, total, twoItems, oneItem, placedOn) => {
  const t = messages.orders;
  const row = (number: string) => screen.getByText(number).closest('li') as HTMLElement;

  it('lists each order with its number, Cairo date, item count, total and status', async () => {
    serveOrders(orderPage([newer, shipped, delivered, cancelled]));
    renderWithIntl(<OrdersList />, locale);
    const list = await screen.findByRole('list', { name: t.list });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    const first = row(newer.number);
    expect(within(first).getByText(placedOn)).toBeInTheDocument();
    expect(within(first).getByText(twoItems)).toBeInTheDocument();
    expect(within(first).getByText(total)).toBeInTheDocument();
    expect(within(row(shipped.number)).getByText(oneItem)).toBeInTheDocument();
  });

  it.each([
    [newer, 'NEW', 'bg-[#eee8ff]'],
    [shipped, 'SHIPPED', 'bg-[#fff0c2]'],
    [delivered, 'DELIVERED', 'bg-[#ddf7f0]'],
    [cancelled, 'CANCELLED', 'bg-[#fde7e4]'],
  ] as [OrderSummary, keyof typeof t.status, string][])(
    'colors the %s chip',
    async (order, status, color) => {
      serveOrders(orderPage([order]));
      renderWithIntl(<OrdersList />, locale);
      // eslint-disable-next-line security/detect-object-injection -- status comes from the table
      const chip = await screen.findByText(t.status[status]);
      expect(chip).toHaveClass(color);
    },
  );

  it('opens an order to show its lines as they were bought', async () => {
    const user = userEvent.setup();
    serveOrders(orderPage([newer]));
    server.use(
      http.get(api(`/orders/${newer.id}`), () =>
        HttpResponse.json(
          orderDetail({
            items: [
              {
                productId: 'p-buds',
                nameAr: 'سماعة قديمة',
                nameEn: 'Old Buds Name',
                imageUrl: '/seed/p1.jpg',
                unitPriceEgp: 1299,
                quantity: 2,
                lineTotalEgp: 2598,
              },
            ],
          }),
        ),
      ),
    );
    renderWithIntl(<OrdersList />, locale);
    const toggle = await screen.findByRole('button', {
      name: t.showItems.replace('{number}', newer.number),
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(
      await screen.findByText(locale === 'ar' ? 'سماعة قديمة' : 'Old Buds Name'),
    ).toBeInTheDocument();
    const hide = screen.getByRole('button', {
      name: t.hideItems.replace('{number}', newer.number),
    });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    await user.click(hide);
    expect(
      screen.queryByText(locale === 'ar' ? 'سماعة قديمة' : 'Old Buds Name'),
    ).not.toBeInTheDocument();
  });

  it('says so when an order’s lines cannot be loaded', async () => {
    const user = userEvent.setup();
    serveOrders(orderPage([newer]));
    server.use(http.get(api(`/orders/${newer.id}`), () => new HttpResponse(null, { status: 404 })));
    renderWithIntl(<OrdersList />, locale);
    await user.click(
      await screen.findByRole('button', { name: t.showItems.replace('{number}', newer.number) }),
    );
    expect(await screen.findByText(t.linesError)).toBeInTheDocument();
  });

  it('pages through older orders', async () => {
    const user = userEvent.setup();
    const asked = serveOrders(
      orderPage([newer], { page: 1, totalPages: 2, total: 2 }),
      orderPage([shipped], { page: 2, totalPages: 2, total: 2 }),
    );
    renderWithIntl(<OrdersList />, locale);
    expect(await screen.findByRole('button', { name: t.previous })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.next }));
    expect(await screen.findByText(shipped.number)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.next })).toBeDisabled();
    expect(asked).toEqual([1, 2]);
    await user.click(screen.getByRole('button', { name: t.previous }));
    expect(await screen.findByText(newer.number)).toBeInTheDocument();
  });

  it('shows the empty state with a way to the products', async () => {
    serveOrders(orderPage([]));
    renderWithIntl(<OrdersList />, locale);
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.startShopping })).toHaveAttribute('href', '/search');
  });

  it('shows a loading state, then an error with a retry', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(api('/orders'), () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(orderPage([newer]));
      }),
    );
    renderWithIntl(<OrdersList />, locale);
    expect(screen.getByRole('status', { name: t.loading })).toBeInTheDocument();
    expect(await screen.findByText(t.loadError)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText(newer.number)).toBeInTheDocument();
  });
});
