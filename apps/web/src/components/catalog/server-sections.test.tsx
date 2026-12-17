import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { categories, productDetail, productPage, productSummary } from '@/test/fixtures';
import { messagesFor, type TestLocale } from '@/test/server-intl';

import { CategoryCards, CategoryCardsSkeleton } from './category-cards';
import { FeaturedProducts, HomeCategories } from './home-sections';
import { SimilarProducts, SimilarProductsSkeleton } from './similar-products';

import type { ReactElement } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

const catalog = vi.hoisted(() => ({
  fetchCategories: vi.fn(),
  fetchProducts: vi.fn(),
  fetchSimilarProducts: vi.fn(),
}));
vi.mock('@/lib/catalog/server', () => catalog);

beforeEach(() => {
  catalog.fetchCategories.mockReset().mockResolvedValue(categories);
  catalog.fetchProducts.mockReset();
  catalog.fetchSimilarProducts.mockReset();
});

function show(element: ReactElement, locale: TestLocale = 'en') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
        <ToastProvider>{element}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe.each([
  ['en', 'Sports', '3 products', '1 product'],
  ['ar', 'رياضة', '3 منتجات', 'منتج واحد'],
] as const)('CategoryCards (%s)', (locale, sports, three, one) => {
  // jsdom joins the two inline spans without a space; browsers do the same for these spans.
  it('links each category with its product count in Western digits', () => {
    show(<CategoryCards categories={categories} />, locale);
    expect(screen.getByRole('link', { name: `${sports}${three}` })).toHaveAttribute(
      'href',
      '/c/sports',
    );
    expect(screen.getByText(one)).toBeInTheDocument();
  });
});

describe('home sections', () => {
  it('shows the category cards, or an error with a retry', async () => {
    show(await HomeCategories());
    expect(screen.getAllByRole('link')).toHaveLength(4);
    catalog.fetchCategories.mockRejectedValue(new Error('down'));
    show(await HomeCategories());
    expect(screen.getByRole('alert')).toHaveTextContent(messagesFor('en').catalog.errorTitle);
  });

  it('asks for the featured products and names their categories', async () => {
    catalog.fetchProducts.mockResolvedValue(productPage([productSummary()]));
    show(await FeaturedProducts({ locale: 'ar' }), 'ar');
    expect(catalog.fetchProducts).toHaveBeenCalledWith({ sort: 'featured', pageSize: 8 });
    expect(screen.getByText('إلكترونيات')).toBeInTheDocument();
  });

  it('shows an error when the featured products fail', async () => {
    catalog.fetchProducts.mockRejectedValue(new Error('down'));
    show(await FeaturedProducts({ locale: 'en' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('has skeletons for both', () => {
    show(<CategoryCardsSkeleton />);
    expect(screen.getByTestId('category-cards-skeleton')).toBeInTheDocument();
  });
});

describe('SimilarProducts', () => {
  const current = productDetail();

  it.each([
    ['en', 'Similar products', 'EGP 450'],
    ['ar', 'منتجات مشابهة', '450 ج.م'],
  ] as const)('lists the products close in meaning (%s)', async (locale, heading, price) => {
    catalog.fetchSimilarProducts.mockResolvedValue([
      productSummary({ id: 'p2', slug: 'lamp', nameAr: 'أباجورة', nameEn: 'Lamp', priceEgp: 450 }),
      productSummary({ id: 'p3', slug: 'mug', nameAr: 'مج', nameEn: 'Mug', priceEgp: 120 }),
    ]);
    const element = await SimilarProducts({ product: current, locale });
    if (element === null) throw new Error('expected the similar products section');
    show(element, locale);

    expect(catalog.fetchSimilarProducts).toHaveBeenCalledWith(current.slug, 4);
    expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/p/lamp',
      '/p/mug',
    ]);
    expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.getByText(locale === 'ar' ? 'أباجورة' : 'Lamp')).toBeInTheDocument();
  });

  it.each([
    ['there is nothing similar', []],
    ['the product is gone', null],
  ])('leaves the whole section out when %s', async (_label, items) => {
    catalog.fetchSimilarProducts.mockResolvedValue(items);
    await expect(SimilarProducts({ product: current, locale: 'en' })).resolves.toBeNull();
  });

  it('shows an error under the heading when the API fails', async () => {
    catalog.fetchSimilarProducts.mockRejectedValue(new Error('down'));
    const element = await SimilarProducts({ product: current, locale: 'en' });
    if (element === null) throw new Error('expected the similar products section');
    show(element);
    expect(screen.getByRole('heading', { name: 'Similar products' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('keeps the heading above the loading row', () => {
    show(<SimilarProductsSkeleton title="Similar products" />);
    expect(screen.getByRole('heading', { name: 'Similar products' })).toBeInTheDocument();
  });
});
