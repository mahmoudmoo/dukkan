import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, cartLine, cartWith } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';
import type { StockState } from '@dukkan/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CatalogError, CatalogSegmentError } from './catalog-error';
import { PriceTag } from './price-tag';
import { ProductActions } from './product-actions';
import { StockStatus } from './stock-status';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('stock states (%s)', (locale, messages) => {
  const t = messages.catalog.product;

  it.each([
    ['in_stock', null, t.inStock],
    ['low_stock', 3, t.lowStock.replace('{n}', '3')],
    ['out_of_stock', null, t.outOfStock],
  ] as const)('%s', (stockState, stockLeft, label) => {
    renderWithIntl(<StockStatus stockState={stockState} stockLeft={stockLeft} />, locale);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});

describe('PriceTag', () => {
  it('shows the page size price in Arabic with Western digits', () => {
    renderWithIntl(<PriceTag priceEgp={20000} compareAtPriceEgp={null} size="page" />, 'ar');
    expect(screen.getByText('20,000 ج.م')).toBeInTheDocument();
    expect(screen.queryByRole('deletion')).not.toBeInTheDocument();
  });
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ProductActions (%s)', (locale, messages) => {
  const t = messages.catalog;
  const quantity = () =>
    within(screen.getByRole('group', { name: t.product.quantity })).getByRole('status');
  const show = (stockState: StockState, stockLeft: number | null) =>
    renderWithIntl(
      <ProductActions
        productId="p-buds"
        stockState={stockState}
        stockLeft={stockLeft}
        product={{ slug: 'sport-buds-pro', name: 'Sport Buds Pro' }}
      />,
      locale,
      { assistant: true },
    );

  it('steps the quantity between 1 and the units left', async () => {
    const user = userEvent.setup();
    show('low_stock', 2);
    const less = screen.getByRole('button', { name: t.product.decrease });
    const more = screen.getByRole('button', { name: t.product.increase });
    expect(quantity()).toHaveTextContent('1');
    expect(less).toBeDisabled();
    await user.click(more);
    expect(quantity()).toHaveTextContent('2');
    expect(more).toBeDisabled();
    await user.click(less);
    expect(quantity()).toHaveTextContent('1');
  });

  it('caps an in-stock product at the maximum quantity', async () => {
    const user = userEvent.setup();
    show('in_stock', null);
    const more = screen.getByRole('button', { name: t.product.increase });
    for (let step = 0; step < 12; step += 1) {
      if (!(more as HTMLButtonElement).disabled) await user.click(more);
    }
    expect(quantity()).toHaveTextContent('10');
  });

  it('disables the stepper and the add button when the product is sold out', () => {
    show('out_of_stock', null);
    expect(screen.getByRole('button', { name: t.product.increase })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.product.outOfStock })).toBeDisabled();
    expect(screen.queryByRole('button', { name: t.addToCart })).not.toBeInTheDocument();
  });

  it('adds the chosen quantity, then offers the cart in a toast', async () => {
    const user = userEvent.setup();
    let added: unknown;
    server.use(
      http.post(api('/cart/items'), async ({ request }) => {
        added = await request.json();
        return HttpResponse.json(cartWith([cartLine({ quantity: 3 })]));
      }),
    );
    show('in_stock', null);
    await user.click(screen.getByRole('button', { name: t.product.increase }));
    await user.click(screen.getByRole('button', { name: t.product.increase }));
    await user.click(screen.getByRole('button', { name: t.addToCart }));
    expect(await screen.findByText(messages.cart.added)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: messages.cart.viewCart })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(added).toEqual({ productId: 'p-buds', quantity: 3 });
  });

  it('says why an add failed', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/cart/items'), () =>
        HttpResponse.json(
          { error: { code: 'OUT_OF_STOCK', message: 'x', requestId: 'r1' } },
          { status: 409 },
        ),
      ),
    );
    show('in_stock', null);
    await user.click(screen.getByRole('button', { name: t.addToCart }));
    expect(await screen.findByText(messages.cart.errors.outOfStock)).toBeInTheDocument();
  });

  it('opens the assistant with a dialog button', () => {
    show('in_stock', null);
    expect(screen.getByRole('button', { name: t.product.askAbout })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    );
  });
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('CatalogError (%s)', (locale, messages) => {
  it('re-renders the page on retry by default', async () => {
    const user = userEvent.setup();
    router.refresh.mockClear();
    renderWithIntl(<CatalogError />, locale);
    expect(screen.getByRole('alert')).toHaveTextContent(messages.catalog.errorTitle);
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it('refreshes and resets a failed route segment', async () => {
    const user = userEvent.setup();
    const reset = vi.fn();
    router.refresh.mockClear();
    renderWithIntl(<CatalogSegmentError reset={reset} />, locale);
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
  });
});
