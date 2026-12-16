import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { productSummary } from '@/test/fixtures';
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
    renderWithIntl(<ProductCard product={productSummary()} categoryName="Cat" />, locale);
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
    );
    expect(screen.queryByText('-19%')).not.toBeInTheDocument();
    expect(screen.queryByText(old)).not.toBeInTheDocument();
  });

  it('marks an out-of-stock product', () => {
    renderWithIntl(
      <ProductCard product={productSummary({ stockState: 'out_of_stock' })} categoryName="Cat" />,
      locale,
    );
    expect(screen.getByText(messages.catalog.product.outOfStock)).toBeInTheDocument();
  });

  it('keeps the add button in place, disabled, explaining it arrives soon', () => {
    renderWithIntl(<ProductCard product={productSummary()} categoryName="Cat" />, locale);
    const add = screen.getByRole('button', { name: messages.catalog.addToCart });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription(messages.catalog.addToCartSoon);
  });
});

describe('ProductCard photo', () => {
  it('loads eagerly only when asked, and skips a photo from an unknown host', () => {
    const { container, rerender } = renderWithIntl(
      <ProductCard product={productSummary()} categoryName="Cat" eager />,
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
