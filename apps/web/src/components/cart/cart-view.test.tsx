import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, cartLine, cartWith, shopperUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CartView } from './cart-view';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/cart'));
let search = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
afterEach(() => {
  search = '';
});

const buds = cartLine({ productId: 'p-buds', quantity: 2, unitPriceEgp: 1299, stock: 25 });
const mat = cartLine({
  productId: 'p-mat',
  slug: 'yoga-mat',
  nameAr: 'مات يوجا',
  nameEn: 'Yoga Mat',
  quantity: 1,
  unitPriceEgp: 450,
  compareAtPriceEgp: null,
  stock: 2,
});
const gone = cartLine({
  productId: 'p-gone',
  slug: 'old-lamp',
  nameAr: 'لمبة قديمة',
  nameEn: 'Old Lamp',
  quantity: 1,
  unitPriceEgp: 300,
  stock: 0,
  available: false,
});

const serveCart = (cart: ReturnType<typeof cartWith>) => {
  server.use(http.get(api('/cart'), () => HttpResponse.json(cart)));
};
const failure = (code: string, status: number) => () =>
  HttpResponse.json({ error: { code, message: 'x', requestId: 'r1' } }, { status });

describe.each([
  [
    'en',
    en,
    'Sport Buds Pro',
    'Yoga Mat',
    'Old Lamp',
    'EGP 3,048',
    'EGP 2,598',
    ['EGP 50', 'EGP 500'],
  ],
  [
    'ar',
    ar,
    'سماعة سبورت بودز برو',
    'مات يوجا',
    'لمبة قديمة',
    '3,048 ج.م',
    '2,598 ج.م',
    ['50 ج.م', '500 ج.م'],
  ],
] as const)(
  'CartView (%s)',
  (locale, messages, budsName, matName, goneName, total, budsTotal, [fee, matWithFee]) => {
    const t = messages.cart;
    const row = (name: string) => screen.getByRole('link', { name }).closest('li') as HTMLElement;

    it('lists each line with its price, stepper and total, then the summary', async () => {
      serveCart(cartWith([buds, mat]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      const lines = await screen.findByRole('list', { name: t.lines });
      expect(within(lines).getAllByRole('listitem')).toHaveLength(2);
      expect(screen.getByRole('link', { name: budsName })).toHaveAttribute(
        'href',
        '/p/sport-buds-pro',
      );
      expect(within(row(budsName)).getByText(budsTotal)).toBeInTheDocument();
      const summary = screen.getByRole('complementary', { name: t.summary });
      expect(within(summary).getByText(t.free)).toBeInTheDocument();
      expect(within(summary).getAllByText(total)).toHaveLength(2);
    });

    it('stops the stepper at 1 and at the units in stock', async () => {
      serveCart(cartWith([mat]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      const stepper = await screen.findByRole('group', {
        name: t.quantityOf.replace('{name}', matName),
      });
      expect(
        within(stepper).getByRole('button', { name: messages.catalog.product.decrease }),
      ).toBeDisabled();
      expect(
        within(stepper).getByRole('button', { name: messages.catalog.product.increase }),
      ).toBeEnabled();
    });

    it('changes a quantity at once and keeps the answer', async () => {
      const user = userEvent.setup();
      serveCart(cartWith([buds]));
      let sent: unknown;
      server.use(
        http.patch(api('/cart/items/p-buds'), async ({ request }) => {
          sent = await request.json();
          await delay(20);
          return HttpResponse.json(cartWith([{ ...buds, quantity: 3, lineTotalEgp: 3897 }]));
        }),
      );
      renderWithIntl(<CartView />, locale, { toasts: true });
      const stepper = await screen.findByRole('group', {
        name: t.quantityOf.replace('{name}', budsName),
      });
      await user.click(
        within(stepper).getByRole('button', { name: messages.catalog.product.increase }),
      );
      expect(within(stepper).getByText('3')).toBeInTheDocument();
      expect(sent).toEqual({ quantity: 3 });
    });

    it('puts the quantity back and says so when the change fails', async () => {
      const user = userEvent.setup();
      serveCart(cartWith([buds]));
      server.use(http.patch(api('/cart/items/p-buds'), failure('OUT_OF_STOCK', 409)));
      renderWithIntl(<CartView />, locale, { toasts: true });
      const stepper = await screen.findByRole('group', {
        name: t.quantityOf.replace('{name}', budsName),
      });
      await user.click(
        within(stepper).getByRole('button', { name: messages.catalog.product.increase }),
      );
      expect(await screen.findByText(t.errors.outOfStock)).toBeInTheDocument();
      await waitFor(() => {
        expect(within(stepper).getByText('2')).toBeInTheDocument();
      });
    });

    it('removes a line', async () => {
      const user = userEvent.setup();
      serveCart(cartWith([buds, mat]));
      server.use(http.delete(api('/cart/items/p-mat'), () => HttpResponse.json(cartWith([buds]))));
      renderWithIntl(<CartView />, locale, { toasts: true });
      await user.click(
        await screen.findByRole('button', { name: t.removeItem.replace('{name}', matName) }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('link', { name: matName })).not.toBeInTheDocument();
      });
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
    });

    it('marks a line that is no longer available and leaves it out of the total', async () => {
      serveCart(cartWith([buds, gone]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      await screen.findByRole('list', { name: t.lines });
      const line = row(goneName);
      expect(within(line).getByText(t.unavailable)).toBeInTheDocument();
      expect(
        within(line).getByRole('button', { name: messages.catalog.product.increase }),
      ).toBeDisabled();
      expect(
        within(line).getByRole('button', { name: t.removeItem.replace('{name}', goneName) }),
      ).toBeEnabled();
      const summary = screen.getByRole('complementary', { name: t.summary });
      expect(within(summary).getAllByText(budsTotal)).toHaveLength(2);
    });

    it('sends a guest to sign in before checkout', async () => {
      serveCart(cartWith([buds]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      expect(await screen.findByRole('link', { name: t.checkout })).toHaveAttribute(
        'href',
        '/sign-in?next=%2Fcheckout',
      );
      expect(screen.getByText(t.loginNote)).toBeInTheDocument();
    });

    it('sends a signed-in shopper straight to checkout', async () => {
      serveCart(cartWith([buds]));
      server.use(http.get(api('/me'), () => HttpResponse.json(shopperUser)));
      renderWithIntl(<CartView />, locale, { toasts: true });
      await waitFor(() => {
        expect(screen.getByRole('link', { name: t.checkout })).toHaveAttribute('href', '/checkout');
      });
      expect(screen.queryByText(t.loginNote)).not.toBeInTheDocument();
    });

    it('shows the empty state with a way back to the products', async () => {
      renderWithIntl(<CartView />, locale, { toasts: true });
      expect(await screen.findByText(t.empty)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: t.startShopping })).toHaveAttribute(
        'href',
        '/search',
      );
    });

    it('shows a loading state, then an error with a retry', async () => {
      const user = userEvent.setup();
      let calls = 0;
      server.use(
        http.get(api('/cart'), () => {
          calls += 1;
          return calls === 1 ? failure('INTERNAL', 500)() : HttpResponse.json(cartWith([buds]));
        }),
      );
      renderWithIntl(<CartView />, locale, { toasts: true });
      expect(screen.getByRole('status', { name: t.loading })).toBeInTheDocument();
      expect(await screen.findByText(t.loadError)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: messages.common.retry }));
      expect(await screen.findByRole('list', { name: t.lines })).toBeInTheDocument();
    });

    it('charges shipping below EGP 1,500 and adds it to the total', async () => {
      serveCart(cartWith([mat]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      const summary = await screen.findByRole('complementary', { name: t.summary });
      expect(within(summary).getByText(fee)).toBeInTheDocument();
      expect(within(summary).getByText(matWithFee)).toBeInTheDocument();
      expect(within(summary).queryByText(t.free)).not.toBeInTheDocument();
    });

    it('marks the lines that checkout sent back to look at', async () => {
      search = 'review=p-mat,p-unknown';
      serveCart(cartWith([buds, mat]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      expect(await screen.findByRole('alert')).toHaveTextContent(t.reviewTitle);
      expect(within(row(matName)).getByText(t.review)).toBeInTheDocument();
      expect(within(row(budsName)).queryByText(t.review)).not.toBeInTheDocument();
    });

    it('shows no review note when the flagged products have left the cart', async () => {
      search = 'review=p-unknown';
      serveCart(cartWith([buds]));
      renderWithIntl(<CartView />, locale, { toasts: true });
      await screen.findByRole('list', { name: t.lines });
      expect(screen.queryByText(t.reviewTitle)).not.toBeInTheDocument();
    });
  },
);
