import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminOrderPage, AdminOrderSummary, OrderDetail, OrderStatus } from '@dukkan/shared';

import ar from '../../../../messages/ar.json';
import en from '../../../../messages/en.json';
import { OrdersView } from './orders-view';

vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/admin/orders'),
);

const IDS = {
  NEW: 'clorder00000000000000001',
  SHIPPED: 'clorder00000000000000002',
  DELIVERED: 'clorder00000000000000003',
  CANCELLED: 'clorder00000000000000004',
} as const;

function order(status: OrderStatus, overrides: Partial<AdminOrderSummary> = {}): AdminOrderSummary {
  const n = Object.keys(IDS).indexOf(status);
  // eslint-disable-next-line security/detect-object-injection -- closed union
  const id = IDS[status];
  return {
    id,
    number: `DK-${String(1042 - n)}`,
    status,
    paymentStatus: 'PAID',
    totalEgp: 2198,
    itemCount: 2,
    createdAt: '2026-12-16T23:30:00.000Z',
    fullName: `Customer ${status}`,
    city: 'Cairo',
    ...overrides,
  };
}

const ALL = [order('NEW'), order('SHIPPED'), order('DELIVERED'), order('CANCELLED')];

function pageOf(items: AdminOrderSummary[], extra: Partial<AdminOrderPage> = {}): AdminOrderPage {
  return { items, page: 1, pageSize: 20, total: items.length, totalPages: 1, ...extra };
}

function detail(summary: AdminOrderSummary): OrderDetail {
  return {
    id: summary.id,
    number: summary.number,
    status: summary.status,
    paymentStatus: 'PAID',
    totalEgp: 2198,
    itemCount: 2,
    createdAt: summary.createdAt,
    subtotalEgp: 2198,
    shippingEgp: 0,
    shipping: {
      fullName: summary.fullName,
      phone: '01001234567',
      city: 'Cairo',
      addressLine: '12 Tahrir Street, flat 4',
    },
    payment: { status: 'PAID', cardBrand: 'visa', cardLast4: '4242' },
    items: [
      {
        productId: 'p1',
        nameAr: 'سماعة لاسلكية',
        nameEn: 'Wireless Earbuds',
        imageUrl: '/seed/earbuds.jpg',
        unitPriceEgp: 1099,
        quantity: 2,
        lineTotalEgp: 2198,
      },
    ],
  };
}

/** Serves the list (filtered like the API) and each order's detail; records list URLs. */
function serveOrders(orders: AdminOrderSummary[] = ALL) {
  const listCalls: URL[] = [];
  server.use(
    http.get(api('/admin/orders'), ({ request }) => {
      const url = new URL(request.url);
      listCalls.push(url);
      const status = url.searchParams.get('status');
      return HttpResponse.json(
        pageOf(status === null ? orders : orders.filter((o) => o.status === status)),
      );
    }),
    http.get(api('/admin/orders/:id'), ({ params }) => {
      const found = orders.find((o) => o.id === params.id);
      return found ? HttpResponse.json(detail(found)) : new HttpResponse(null, { status: 404 });
    }),
  );
  return listCalls;
}

const error = (status: number, code: string) =>
  HttpResponse.json({ error: { code, message: 'x', requestId: 'r1' } }, { status });

/** A PATCH handler that waits for `release()` before answering, so the optimistic state shows. */
function servePatch(answer: (status: OrderStatus, id: string) => Response) {
  const bodies: { id: string; status: OrderStatus }[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.patch(api('/admin/orders/:id/status'), async ({ params, request }) => {
      const { status } = (await request.json()) as { status: OrderStatus };
      const id = String(params.id);
      bodies.push({ id, status });
      await gate;
      return answer(status, id);
    }),
  );
  return { bodies, release };
}

const fill = (template: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    template,
  );

const rowOf = (number: string) => {
  const row = screen
    .getAllByTestId('admin-order-row')
    .find((element) => element.dataset.number === number);
  if (!row) throw new Error(`no row ${number}`);
  return row;
};

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('OrdersView (%s)', (locale, messages) => {
  const t = messages.admin.orders;
  const status = messages.orders.status;

  it('lists each order with its Cairo date, items, total, status chip and the right action', async () => {
    serveOrders();
    renderWithIntl(<OrdersView />, locale, { toasts: true });

    expect(await screen.findByRole('region', { name: t.tableLabel })).toBeInTheDocument();
    const newRow = rowOf('DK-1042');
    expect(newRow).toHaveTextContent('Customer NEW');
    // 23:30 UTC on Dec 16 is Dec 17 in Cairo.
    expect(newRow).toHaveTextContent('2026-12-17');
    expect(newRow).toHaveTextContent(locale === 'ar' ? '2,198 ج.م' : 'EGP 2,198');
    expect(within(newRow).getByText(status.NEW)).toBeInTheDocument();
    expect(
      within(newRow).getByRole('button', { name: fill(t.markShippedLabel, { number: 'DK-1042' }) }),
    ).toHaveTextContent(t.markShipped);

    const shippedRow = rowOf('DK-1041');
    expect(
      within(shippedRow).getByRole('button', {
        name: fill(t.markDeliveredLabel, { number: 'DK-1041' }),
      }),
    ).toHaveTextContent(t.markDelivered);
    // Speech users say what they see: each action's name starts with its visible words.
    expect(fill(t.markShippedLabel, { number: 'DK-1042' }).startsWith(t.markShipped)).toBe(true);
    expect(fill(t.markDeliveredLabel, { number: 'DK-1041' }).startsWith(t.markDelivered)).toBe(
      true,
    );

    for (const final of ['DK-1040', 'DK-1039']) {
      expect(within(rowOf(final)).queryByRole('button', { name: /DK-/u })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(within(rowOf(final)).getAllByRole('button')).toHaveLength(1);
    }
  });

  it('filters by status with the pills, starting again from page 1', async () => {
    const calls = serveOrders();
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    const pills = screen.getByRole('group', { name: t.filterLabel });
    expect(
      within(pills)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([t.all, status.NEW, status.SHIPPED, status.DELIVERED, status.CANCELLED]);
    expect(within(pills).getByRole('button', { name: t.all })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await userEvent.click(within(pills).getByRole('button', { name: status.SHIPPED }));

    await waitFor(() => {
      expect(screen.getAllByTestId('admin-order-row')).toHaveLength(1);
    });
    expect(rowOf('DK-1041')).toBeInTheDocument();
    expect(within(pills).getByRole('button', { name: status.SHIPPED })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const last = calls.at(-1);
    expect(last?.searchParams.get('status')).toBe('SHIPPED');
    expect(last?.searchParams.get('page')).toBe('1');
  });

  it('says so when no order has the chosen status', async () => {
    serveOrders([order('NEW')]);
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    await userEvent.click(screen.getByRole('button', { name: status.DELIVERED }));

    expect(await screen.findByText(t.emptyFiltered)).toBeInTheDocument();
  });

  it("opens a row to show the order's lines and shipping address", async () => {
    serveOrders();
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    const toggle = within(rowOf('DK-1042')).getByRole('button', {
      name: fill(t.showDetails, { number: 'DK-1042' }),
    });
    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName(fill(t.hideDetails, { number: 'DK-1042' }));
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    if (!panel) throw new Error('panel');
    expect(
      await within(panel).findByText(locale === 'ar' ? 'سماعة لاسلكية' : 'Wireless Earbuds'),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent('12 Tahrir Street, flat 4');
    expect(panel).toHaveTextContent('01001234567');
    expect(within(panel).getByRole('button', { name: t.cancelOrder })).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(panel).not.toBeVisible();
  });

  it('offers no cancel button once an order has shipped', async () => {
    serveOrders();
    renderWithIntl(<OrdersView initialOpenId={IDS.SHIPPED} />, locale, { toasts: true });

    const toggle = await screen.findByRole('button', {
      name: fill(t.hideDetails, { number: 'DK-1041' }),
    });
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    if (!panel) throw new Error('panel');
    expect(await within(panel).findByText('12 Tahrir Street, flat 4')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: t.cancelOrder })).not.toBeInTheDocument();
  });

  it('marks an order shipped at once, before the API answers, then confirms it', async () => {
    serveOrders();
    const patch = servePatch((to, id) =>
      HttpResponse.json({ ...ALL.find((o) => o.id === id), status: to }),
    );
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    await userEvent.click(
      screen.getByRole('button', { name: fill(t.markShippedLabel, { number: 'DK-1042' }) }),
    );

    await waitFor(() => {
      expect(within(rowOf('DK-1042')).getByText(status.SHIPPED)).toBeInTheDocument();
    });
    expect(patch.bodies).toEqual([{ id: IDS.NEW, status: 'SHIPPED' }]);
    patch.release();
    expect(
      await screen.findByText(fill(t.markedShipped, { number: 'DK-1042' })),
    ).toBeInTheDocument();
  });

  it('puts the order back as it was when the API fails, and says so', async () => {
    serveOrders();
    const patch = servePatch(() => error(500, 'INTERNAL_ERROR'));
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    await userEvent.click(
      screen.getByRole('button', { name: fill(t.markDeliveredLabel, { number: 'DK-1041' }) }),
    );
    await waitFor(() => {
      expect(within(rowOf('DK-1041')).getByText(status.DELIVERED)).toBeInTheDocument();
    });
    patch.release();

    expect(await screen.findByText(fill(t.moveFailed, { number: 'DK-1041' }))).toBeInTheDocument();
    await waitFor(() => {
      expect(within(rowOf('DK-1041')).getByText(status.SHIPPED)).toBeInTheDocument();
    });
  });

  it('rolls back and explains when another admin moved the order first', async () => {
    serveOrders();
    const patch = servePatch(() => error(409, 'INVALID_STATUS_TRANSITION'));
    patch.release();
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    await screen.findByRole('region', { name: t.tableLabel });

    await userEvent.click(
      screen.getByRole('button', { name: fill(t.markShippedLabel, { number: 'DK-1042' }) }),
    );

    expect(
      await screen.findByText(fill(t.moveConflict, { number: 'DK-1042' })),
    ).toBeInTheDocument();
    expect(within(rowOf('DK-1042')).getByText(status.NEW)).toBeInTheDocument();
  });

  it('cancels a new order only after the confirmation', async () => {
    serveOrders();
    const patch = servePatch((to, id) =>
      HttpResponse.json({ ...ALL.find((o) => o.id === id), status: to }),
    );
    patch.release();
    renderWithIntl(<OrdersView initialOpenId={IDS.NEW} />, locale, { toasts: true });

    const cancel = await screen.findByRole('button', { name: t.cancelOrder });
    await userEvent.click(cancel);
    let dialog = await screen.findByRole('dialog', {
      name: fill(t.cancelTitle, { number: 'DK-1042' }),
    });
    expect(dialog).toHaveTextContent(locale === 'ar' ? 'المنتجين هيرجعوا' : '2 items go');
    await userEvent.click(within(dialog).getByRole('button', { name: t.cancelKeep }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(patch.bodies).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: t.cancelOrder }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: t.cancelConfirm }));

    expect(await screen.findByText(fill(t.cancelled, { number: 'DK-1042' }))).toBeInTheDocument();
    expect(patch.bodies).toEqual([{ id: IDS.NEW, status: 'CANCELLED' }]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says when there are no orders, and offers a retry when the list fails', async () => {
    server.use(http.get(api('/admin/orders'), () => error(500, 'INTERNAL_ERROR')));
    renderWithIntl(<OrdersView />, locale, { toasts: true });
    expect(screen.getByTestId('orders-loading')).toBeInTheDocument();

    expect(await screen.findByText(t.loadError)).toBeInTheDocument();
    serveOrders([]);
    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(await screen.findByText(t.empty)).toBeInTheDocument();
  });
});

describe('OrdersView paging', () => {
  it('moves between pages of 20', async () => {
    const calls: URL[] = [];
    server.use(
      http.get(api('/admin/orders'), ({ request }) => {
        const url = new URL(request.url);
        calls.push(url);
        const page = Number(url.searchParams.get('page'));
        return HttpResponse.json(
          pageOf([order('NEW', { number: `DK-${String(page)}` })], {
            page,
            total: 21,
            totalPages: 2,
          }),
        );
      }),
    );
    renderWithIntl(<OrdersView />, 'en', { toasts: true });
    const t = en.admin.orders;

    await screen.findByText('DK-1');
    await userEvent.click(screen.getByRole('button', { name: t.next }));
    expect(await screen.findByText('DK-2')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.previous }));
    expect(await screen.findByText('DK-1')).toBeInTheDocument();
    expect(calls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2', '1']);
  });
});
