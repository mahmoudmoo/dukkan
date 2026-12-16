import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';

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

  it('steps the quantity between 1 and the units left', async () => {
    const user = userEvent.setup();
    renderWithIntl(<ProductActions stockState="low_stock" stockLeft={2} />, locale);
    const less = screen.getByRole('button', { name: t.product.decrease });
    const more = screen.getByRole('button', { name: t.product.increase });
    expect(screen.getByRole('status')).toHaveTextContent('1');
    expect(less).toBeDisabled();
    await user.click(more);
    expect(screen.getByRole('status')).toHaveTextContent('2');
    expect(more).toBeDisabled();
    await user.click(less);
    expect(screen.getByRole('status')).toHaveTextContent('1');
  });

  it('caps an in-stock product at the maximum quantity', async () => {
    const user = userEvent.setup();
    renderWithIntl(<ProductActions stockState="in_stock" stockLeft={null} />, locale);
    const more = screen.getByRole('button', { name: t.product.increase });
    for (let step = 0; step < 12; step += 1) {
      if (!(more as HTMLButtonElement).disabled) await user.click(more);
    }
    expect(screen.getByRole('status')).toHaveTextContent('10');
  });

  it('cannot pick a quantity when the product is sold out', () => {
    renderWithIntl(<ProductActions stockState="out_of_stock" stockLeft={null} />, locale);
    expect(screen.getByRole('status')).toHaveTextContent('0');
    expect(screen.getByRole('button', { name: t.product.increase })).toBeDisabled();
  });

  it('shows add-to-cart and ask-the-assistant, explaining they arrive soon', () => {
    renderWithIntl(<ProductActions stockState="in_stock" stockLeft={null} />, locale);
    expect(screen.getByRole('button', { name: t.addToCart })).toHaveAccessibleDescription(
      t.addToCartSoon,
    );
    expect(screen.getByRole('button', { name: t.product.askAbout })).toHaveAccessibleDescription(
      t.assistantSoon,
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
