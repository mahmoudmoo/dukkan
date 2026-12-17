import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, orderDetail } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { OrderPlaced } from './order-placed';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/orders'));

const order = orderDetail();

describe.each([
  ['en', en, 'EGP 2,598'],
  ['ar', ar, '2,598 ج.م'],
] as const)('OrderPlaced (%s)', (locale, messages, total) => {
  const t = messages.orders.placed;

  it('shows the order number and total, with the ways onward', async () => {
    server.use(http.get(api(`/orders/${order.id}`), () => HttpResponse.json(order)));
    renderWithIntl(<OrderPlaced orderId={order.id} />, locale);
    expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeInTheDocument();
    expect(screen.getByText('DK-100231')).toBeInTheDocument();
    expect(screen.getByText(total)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.track })).toHaveAttribute('href', '/orders');
    expect(screen.getByRole('link', { name: t.keepShopping })).toHaveAttribute('href', '/');
  });

  it('says the order was not found, with a way to My orders', async () => {
    server.use(http.get(api(`/orders/${order.id}`), () => new HttpResponse(null, { status: 404 })));
    renderWithIntl(<OrderPlaced orderId={order.id} />, locale);
    expect(await screen.findByText(t.notFound)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.track })).toHaveAttribute('href', '/orders');
  });

  it('offers a retry when the order could not be loaded', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(api(`/orders/${order.id}`), () => {
        calls += 1;
        return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(order);
      }),
    );
    renderWithIntl(<OrderPlaced orderId={order.id} />, locale);
    await user.click(await screen.findByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText('DK-100231')).toBeInTheDocument();
  });
});
