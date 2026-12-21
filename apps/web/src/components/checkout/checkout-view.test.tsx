import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser, api, cartLine, cartWith } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';
import { IDEMPOTENCY_KEY_HEADER } from '@dukkan/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CheckoutView } from './checkout-view';

vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/checkout'),
);

const ORDER_ID = 'ordaaaaaaaaaaaaaaaaaaaa1';
const placed = { orderId: ORDER_ID, number: 'DK-100231', status: 'NEW', totalEgp: 2598 };
const buds = cartLine({ productId: 'p-buds', quantity: 2, unitPriceEgp: 1299 });
const mat = cartLine({
  productId: 'p-mat',
  slug: 'yoga-mat',
  nameAr: 'مات يوجا',
  nameEn: 'Yoga Mat',
  quantity: 1,
  unitPriceEgp: 450,
});

const serveCart = (cart: ReturnType<typeof cartWith>) => {
  server.use(http.get(api('/cart'), () => HttpResponse.json(cart)));
};
const failure =
  (code: string, status: number, details: { path: string; message: string }[] = []) =>
  () =>
    HttpResponse.json({ error: { code, message: 'x', requestId: 'r1', details } }, { status });

interface Sent {
  key: string | null;
  body: unknown;
  url: string;
}

/** Answers `POST /checkout` with each reply in turn (the last one repeats) and records requests. */
function serveCheckout(...replies: ((request: Request) => Response | Promise<Response>)[]) {
  const sent: Sent[] = [];
  server.use(
    http.post(api('/checkout'), async ({ request }) => {
      sent.push({
        key: request.headers.get(IDEMPOTENCY_KEY_HEADER),
        body: await request.clone().json(),
        url: request.url,
      });
      const reply = replies[Math.min(sent.length, replies.length) - 1];
      if (!reply) throw new Error('no reply');
      return reply(request);
    }),
  );
  return sent;
}

beforeEach(() => {
  router.replace.mockClear();
});

describe.each([
  ['en', en, 'Cairo', 'EGP 2,598', 'EGP 50', 'EGP 500'],
  ['ar', ar, 'القاهرة', '2,598 ج.م', '50 ج.م', '500 ج.م'],
] as const)('CheckoutView (%s)', (locale, messages, cairo, budsTotal, fee, matTotal) => {
  const t = messages.checkout;

  async function fill(user: UserEvent, card = '4242 4242 4242 4242') {
    await user.type(await screen.findByRole('textbox', { name: t.fullName }), 'Mona Shopper');
    await user.type(screen.getByRole('textbox', { name: t.phone }), '0101 234 5678');
    await user.selectOptions(screen.getByRole('combobox', { name: t.city }), cairo);
    await user.type(screen.getByRole('textbox', { name: t.address }), '12 Nile Street, flat 4');
    await user.type(screen.getByRole('textbox', { name: t.cardNumber }), card);
    await user.type(screen.getByRole('textbox', { name: t.expiry }), '12/30');
    await user.type(screen.getByRole('textbox', { name: t.cvc }), '123');
  }
  const placeOrder = () => screen.getByRole('button', { name: t.placeOrder });

  it('shows the order summary with free shipping from EGP 1,500', async () => {
    serveCart(cartWith([buds]));
    renderWithIntl(<CheckoutView />, locale);
    const summary = await screen.findByRole('complementary', { name: t.summary });
    expect(within(summary).getAllByText(budsTotal)).toHaveLength(2);
    expect(within(summary).getByText(t.free)).toBeInTheDocument();
  });

  it('adds the shipping fee below EGP 1,500', async () => {
    serveCart(cartWith([mat]));
    renderWithIntl(<CheckoutView />, locale);
    const summary = await screen.findByRole('complementary', { name: t.summary });
    expect(within(summary).getByText(fee)).toBeInTheDocument();
    expect(within(summary).getByText(matTotal)).toBeInTheDocument();
    expect(within(summary).getByText(t.freeOver)).toBeInTheDocument();
  });

  it('shows the test cards and never lets the browser keep card details', async () => {
    serveCart(cartWith([buds]));
    renderWithIntl(<CheckoutView />, locale);
    expect(await screen.findByText(/4242 4242 4242 4242/)).toHaveTextContent('4000 0000 0000 0002');
    for (const name of [t.cardNumber, t.expiry, t.cvc]) {
      expect(screen.getByRole('textbox', { name })).toHaveAttribute('autocomplete', 'off');
    }
    expect(screen.getByRole('form', { name: t.title })).toHaveAttribute('method', 'post');
  });

  it('checks every field before sending anything', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    const sent = serveCheckout(() => HttpResponse.json(placed, { status: 201 }));
    renderWithIntl(<CheckoutView />, locale);
    await user.click(await screen.findByRole('button', { name: t.placeOrder }));
    for (const message of [
      t.errors.fullName,
      t.errors.phone,
      t.errors.city,
      t.errors.addressLine,
      t.errors.cardNumber,
      t.errors.expiry,
      t.errors.cvc,
    ]) {
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(screen.getByRole('textbox', { name: t.fullName })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(sent).toHaveLength(0);
  });

  it('refuses a phone that is not an Egyptian mobile and an expiry not in MM/YY', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.clear(screen.getByRole('textbox', { name: t.phone }));
    await user.type(screen.getByRole('textbox', { name: t.phone }), '0201234567');
    await user.clear(screen.getByRole('textbox', { name: t.expiry }));
    await user.type(screen.getByRole('textbox', { name: t.expiry }), '13/30');
    await user.click(placeOrder());
    expect(await screen.findByText(t.errors.phone)).toBeInTheDocument();
    expect(screen.getByText(t.errors.expiry)).toBeInTheDocument();
    expect(screen.queryByText(t.errors.fullName)).not.toBeInTheDocument();
  });

  it('places the order once and opens the confirmation', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    const sent = serveCheckout(async () => {
      await delay(30);
      return HttpResponse.json(placed, { status: 201 });
    });
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    await user.click(screen.getByRole('button', { name: t.placing }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(`/orders/${ORDER_ID}/placed`);
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[0]?.url).toBe(api('/checkout'));
    expect(sent[0]?.body).toEqual({
      shipping: {
        fullName: 'Mona Shopper',
        phone: '01012345678',
        city: 'Cairo',
        addressLine: '12 Nile Street, flat 4',
      },
      payment: { cardNumber: '4242424242424242', expMonth: 12, expYear: 2030, cvc: '123' },
    });
    expect(screen.getByRole('button', { name: t.placing })).toBeDisabled();
  });

  it('sends the same Idempotency-Key again after a network error', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    const sent = serveCheckout(
      () => HttpResponse.error(),
      () => HttpResponse.json(placed, { status: 201 }),
    );
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.network);
    expect(router.replace).not.toHaveBeenCalled();
    await user.click(placeOrder());
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(`/orders/${ORDER_ID}/placed`);
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });

  it('says a declined card was declined and places no order', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    serveCheckout(failure('PAYMENT_DECLINED', 402));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user, '4000 0000 0000 0002');
    await user.click(placeOrder());
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.declined);
    expect(router.replace).not.toHaveBeenCalled();
    expect(placeOrder()).toBeEnabled();
  });

  it('links back to the cart with the sold-out products marked', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds, mat]));
    serveCheckout(failure('OUT_OF_STOCK', 409, [{ path: 'productId', message: 'p-mat' }]));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent(t.errors.outOfStock);
    expect(within(banner).getByRole('link', { name: t.errors.reviewCart })).toHaveAttribute(
      'href',
      '/cart?review=p-mat',
    );
  });

  it('warns up front when a product in the cart is no longer available', async () => {
    serveCart(cartWith([buds, cartLine({ ...mat, available: false, stock: 0 })]));
    renderWithIntl(<CheckoutView />, locale);
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent(t.errors.cartChanged);
    expect(within(banner).getByRole('link', { name: t.errors.reviewCart })).toHaveAttribute(
      'href',
      '/cart?review=p-mat',
    );
  });

  it('points to My orders when the attempt may already be placed', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    serveCheckout(failure('IDEMPOTENCY_MISMATCH', 422));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent(t.errors.alreadyPlaced);
    expect(within(banner).getByRole('link', { name: t.errors.myOrders })).toHaveAttribute(
      'href',
      '/orders',
    );
  });

  it('tells an admin up front that orders need a shopper account', async () => {
    serveCart(cartWith([buds]));
    server.use(http.get(api('/me'), () => HttpResponse.json(adminUser)));
    renderWithIntl(<CheckoutView />, locale);

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.adminAccount);
  });

  it.each([
    ['RATE_LIMITED', 429, 'rateLimited'],
    ['FORBIDDEN', 403, 'adminAccount'],
    ['CART_EMPTY', 400, 'cartEmpty'],
    ['VALIDATION_ERROR', 400, 'generic'],
  ] as const)('shows %s as its own message', async (code, status, key) => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    serveCheckout(failure(code, status));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    // eslint-disable-next-line security/detect-object-injection -- key comes from the table above
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors[key]);
  });

  it('sends a shopper whose session ended to sign in', async () => {
    const user = userEvent.setup();
    serveCart(cartWith([buds]));
    serveCheckout(() => new HttpResponse(null, { status: 401 }));
    renderWithIntl(<CheckoutView />, locale);
    await fill(user);
    await user.click(placeOrder());
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/sign-in?next=%2Fcheckout');
    });
  });

  it('has nothing to check out with an empty cart', async () => {
    renderWithIntl(<CheckoutView />, locale);
    expect(await screen.findByText(t.emptyCart)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.startShopping })).toHaveAttribute('href', '/search');
    expect(screen.queryByRole('button', { name: t.placeOrder })).not.toBeInTheDocument();
  });

  it('shows a loading state, then an error with a retry', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(api('/cart'), () => {
        calls += 1;
        return calls === 1 ? failure('INTERNAL_ERROR', 500)() : HttpResponse.json(cartWith([buds]));
      }),
    );
    renderWithIntl(<CheckoutView />, locale);
    expect(screen.getByRole('status', { name: t.loading })).toBeInTheDocument();
    expect(await screen.findByText(t.loadError)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('textbox', { name: t.fullName })).toBeInTheDocument();
  });
});
