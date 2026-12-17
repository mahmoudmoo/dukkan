import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, cartLine, cartWith, productSummary } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CategoryChip } from './category-chip';
import { ProductCard } from './product-card';
import { ProductGrid, ProductGridSkeleton } from './product-grid';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

describe.each([
  ['en', en, 'Sport Buds Pro', 'EGP 1,299', 'EGP 1,599'],
  ['ar', ar, 'سماعة سبورت بودز برو', '1,299 ج.م', '1,599 ج.م'],
] as const)('ProductCard (%s)', (locale, messages, name, price, old) => {
  it('shows the name as the link, the price, the old price and the discount', () => {
    renderWithIntl(<ProductCard product={productSummary()} categoryName="Cat" />, locale, {
      toasts: true,
    });
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/p/sport-buds-pro');
    expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.getByText(old).tagName).toBe('DEL');
    expect(screen.getByText(messages.catalog.wasPrice.replace('{price}', old))).toBeInTheDocument();
    expect(screen.getByText('-19%')).toBeInTheDocument();
    expect(
      screen.getByText(messages.catalog.discount.replace('{percent}', '19')),
    ).toBeInTheDocument();
    expect(screen.getByText('Cat')).toBeInTheDocument();
    expect(screen.queryByText(messages.catalog.product.outOfStock)).not.toBeInTheDocument();
  });

  it('has no badge or old price without a discount', () => {
    renderWithIntl(
      <ProductCard
        product={productSummary({ compareAtPriceEgp: null, discountPercent: null })}
        categoryName="Cat"
      />,
      locale,
      { toasts: true },
    );
    expect(screen.queryByText('-19%')).not.toBeInTheDocument();
    expect(screen.queryByText(old)).not.toBeInTheDocument();
  });

  it('shows a match badge on search results, with an out-of-stock label below it', () => {
    renderWithIntl(
      <ProductCard
        product={productSummary({ stockState: 'out_of_stock' })}
        categoryName="Cat"
        matchPercent={84}
      />,
      locale,
      { toasts: true },
    );
    expect(screen.getByTestId('match-badge')).toHaveTextContent(
      messages.catalog.match.replace('{n}', '84'),
    );
    expect(screen.getByText(messages.catalog.product.outOfStock)).toHaveClass('top-11');
  });

  it('marks an out-of-stock product', () => {
    renderWithIntl(
      <ProductCard product={productSummary({ stockState: 'out_of_stock' })} categoryName="Cat" />,
      locale,
      { toasts: true },
    );
    expect(screen.getByText(messages.catalog.product.outOfStock)).toBeInTheDocument();
  });

  it('adds one unit with the "+" button and says so with a link to the cart', async () => {
    const user = userEvent.setup();
    let added: unknown;
    server.use(
      http.post(api('/cart/items'), async ({ request }) => {
        added = await request.json();
        return HttpResponse.json(cartWith([cartLine({ quantity: 1 })]));
      }),
    );
    renderWithIntl(<ProductCard product={productSummary()} categoryName="Cat" />, locale, {
      toasts: true,
    });
    await user.click(
      screen.getByRole('button', { name: messages.cart.addOne.replace('{name}', name) }),
    );
    expect(await screen.findByText(messages.cart.added)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: messages.cart.viewCart })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(added).toEqual({ productId: 'p-buds', quantity: 1 });
  });

  it('disables the "+" button of a sold-out product and says why', () => {
    renderWithIntl(
      <ProductCard product={productSummary({ stockState: 'out_of_stock' })} categoryName="Cat" />,
      locale,
      { toasts: true },
    );
    const add = screen.getByRole('button', {
      name: (label) => label.endsWith(messages.catalog.product.outOfStock),
    });
    expect(add).toBeDisabled();
  });
});

describe('ProductCard photo', () => {
  it('loads eagerly only when asked, and skips a photo from an unknown host', () => {
    const { container, rerender } = renderWithIntl(
      <ProductCard product={productSummary()} categoryName="Cat" eager />,
      'en',
      { toasts: true },
    );
    expect(container.querySelector('img')).toHaveAttribute('loading', 'eager');
    rerender(
      <ProductCard
        product={productSummary({ imageUrl: 'https://evil.example/x.jpg' })}
        categoryName="Cat"
      />,
    );
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('ProductGrid', () => {
  it('lists the products with their category names', () => {
    renderWithIntl(
      <ProductGrid
        products={[
          productSummary(),
          productSummary({ id: 'p2', slug: 'mat', nameEn: 'Yoga Mat', categoryKey: 'sports' }),
          productSummary({ id: 'p3', slug: 'x', nameEn: 'Mystery', categoryKey: 'toys' }),
        ]}
        categoryNames={{ electronics: 'Electronics', sports: 'Sports' }}
        eagerCount={1}
      />,
      'en',
      { toasts: true },
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Sports')).toBeInTheDocument();
    // A category the page does not know shows its key rather than nothing.
    expect(screen.getByText('toys')).toBeInTheDocument();
  });

  it('has a skeleton hidden from assistive technology', () => {
    renderWithIntl(<ProductGridSkeleton count={3} />);
    const skeleton = screen.getByTestId('product-grid-skeleton');
    expect(skeleton.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
  });
});

describe('CategoryChip', () => {
  it('uses the category tint', () => {
    renderWithIntl(<CategoryChip categoryKey="home" name="Home" size="page" />);
    expect(screen.getByText('Home')).toHaveStyle({ backgroundColor: '#dcd2ff' });
  });
});
