import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistantProvider } from '@/components/assistant/assistant-provider';
import { ToastProvider } from '@/components/ui/toast';
import { getSiteUrl } from '@/lib/site-url';
import { categories, productDetail, productPage, productSummary } from '@/test/fixtures';
import { messagesFor, type TestLocale } from '@/test/server-intl';

import CategoryError from './c/[key]/error';
import CategoryLoading from './c/[key]/loading';
import CategoryPage, { generateMetadata as categoryMetadata } from './c/[key]/page';
import ProductError from './p/[slug]/error';
import ProductLoading from './p/[slug]/loading';
import ProductPage, { generateMetadata as productMetadata } from './p/[slug]/page';

import type { ReactElement } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/c/sports'),
);
vi.mock('@/components/catalog/similar-products', () => ({
  SimilarProducts: () => <p>similar section</p>,
  SimilarProductsSkeleton: () => null,
}));
const catalog = vi.hoisted(() => ({
  fetchCategories: vi.fn(),
  fetchProducts: vi.fn(),
  fetchProduct: vi.fn(),
}));
vi.mock('@/lib/catalog/server', () => catalog);

beforeEach(() => {
  catalog.fetchCategories.mockReset().mockResolvedValue(categories);
  catalog.fetchProducts
    .mockReset()
    .mockResolvedValue(productPage([productSummary({ categoryKey: 'sports' })], { total: 3 }));
  catalog.fetchProduct.mockReset().mockResolvedValue(productDetail());
});

function show(element: ReactElement, locale: TestLocale) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
        <ToastProvider>
          <AssistantProvider>{element}</AssistantProvider>
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const categoryArgs = (locale: string, key: string, price?: string) => ({
  params: Promise.resolve({ locale, key }),
  searchParams: Promise.resolve(price === undefined ? {} : { price }),
});
const productArgs = (locale: string, slug: string) => ({
  params: Promise.resolve({ locale, slug }),
});

describe.each([
  ['en', 'Sports', '3 products'],
  ['ar', 'رياضة', '3 منتجات'],
] as const)('category page (%s)', (locale, title, count) => {
  it('shows the name, the count, the price pills and the first page', async () => {
    show(await CategoryPage(categoryArgs(locale, 'sports')), locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(screen.getByTestId('result-count')).toHaveTextContent(count);
    expect(
      screen.getByRole('button', { name: messagesFor(locale).catalog.price.any }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(catalog.fetchProducts).toHaveBeenCalledWith({
      category: 'sports',
      maxPrice: undefined,
      page: 1,
      pageSize: 12,
    });
  });

  it('applies the price filter from the URL', async () => {
    show(await CategoryPage(categoryArgs(locale, 'sports', 'u2000')), locale);
    expect(catalog.fetchProducts).toHaveBeenCalledWith(expect.objectContaining({ maxPrice: 1999 }));
    expect(
      screen.getByRole('button', { name: messagesFor(locale).catalog.price.u2000 }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('has localized metadata', async () => {
    const metadata = await categoryMetadata(categoryArgs(locale, 'sports'));
    expect(metadata.title).toBe(title);
    expect(metadata.alternates?.canonical).toBe(`${getSiteUrl()}/${locale}/c/sports`);
  });
});

describe('category page edge cases', () => {
  it('404s for an unknown category or locale', async () => {
    await expect(CategoryPage(categoryArgs('en', 'toys'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(CategoryPage(categoryArgs('fr', 'sports'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('lets an API failure reach the error boundary', async () => {
    catalog.fetchCategories.mockRejectedValue(new Error('down'));
    await expect(CategoryPage(categoryArgs('en', 'sports'))).rejects.toThrow('down');
    await expect(categoryMetadata(categoryArgs('en', 'sports'))).resolves.toEqual({});
  });

  it('has no metadata for an unknown category or locale', async () => {
    await expect(categoryMetadata(categoryArgs('en', 'toys'))).resolves.toEqual({});
    await expect(categoryMetadata(categoryArgs('xx', 'sports'))).resolves.toEqual({});
  });
});

describe.each([
  ['en', 'Sport Buds Pro', 'EGP 1,299', 'Back to Electronics', 'Wireless earbuds for the gym.'],
  ['ar', 'سماعة سبورت بودز برو', '1,299 ج.م', 'رجوع لـإلكترونيات', 'سماعة لاسلكية للجيم.'],
] as const)('product page (%s)', (locale, name, price, back, description) => {
  it('shows the product with its price, stock, actions and similar products', async () => {
    show(await ProductPage(productArgs(locale, 'sport-buds-pro')), locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name);
    expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.getByText(messagesFor(locale).catalog.product.inStock)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: back })).toHaveAttribute('href', '/c/electronics');
    expect(screen.getByRole('img', { name })).toHaveAttribute('fetchpriority', 'high');
    expect(screen.getByText('-19%')).toBeInTheDocument();
    expect(screen.getByText('similar section')).toBeInTheDocument();
  });

  it('has metadata with an absolute Open Graph image', async () => {
    const metadata = await productMetadata(productArgs(locale, 'sport-buds-pro'));
    const site = getSiteUrl();
    expect(metadata.title).toBe(name);
    expect(metadata.openGraph).toMatchObject({
      url: `${site}/${locale}/p/sport-buds-pro`,
      images: [{ url: `${site}/seed/p1.jpg`, alt: name }],
    });
  });
});

describe('product page edge cases', () => {
  it('keeps a Blob image URL as it is in Open Graph', async () => {
    const blob = 'https://abc.public.blob.vercel-storage.com/products/x.jpg';
    catalog.fetchProduct.mockResolvedValue(
      productDetail({ imageUrl: blob, compareAtPriceEgp: null, discountPercent: null }),
    );
    const metadata = await productMetadata(productArgs('en', 'sport-buds-pro'));
    expect(metadata.openGraph).toMatchObject({ images: [{ url: blob }] });
    show(await ProductPage(productArgs('en', 'sport-buds-pro')), 'en');
    expect(screen.queryByText('-19%')).not.toBeInTheDocument();
  });

  it('404s for an unknown product or locale', async () => {
    catalog.fetchProduct.mockResolvedValue(null);
    await expect(ProductPage(productArgs('en', 'gone'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(productMetadata(productArgs('en', 'gone'))).resolves.toEqual({});
    await expect(ProductPage(productArgs('fr', 'gone'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(productMetadata(productArgs('fr', 'gone'))).resolves.toEqual({});
  });
});

describe('loading and error states', () => {
  it('renders skeletons while loading', () => {
    const { container: category } = render(<CategoryLoading />);
    expect(category.querySelector('[aria-busy="true"]')).not.toBeNull();
    const { container: product } = render(<ProductLoading />);
    expect(product.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it.each([CategoryError, ProductError])('offers a retry', (ErrorBoundary) => {
    show(<ErrorBoundary reset={vi.fn()} />, 'en');
    expect(screen.getByRole('alert')).toHaveTextContent(messagesFor('en').catalog.errorTitle);
  });
});
