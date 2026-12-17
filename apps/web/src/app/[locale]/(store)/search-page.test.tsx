import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { categories, productPage, productSummary } from '@/test/fixtures';
import { messagesFor, type TestLocale } from '@/test/server-intl';

import SearchError from './search/error';
import SearchLoading from './search/loading';
import SearchPage, { generateMetadata } from './search/page';

import type { ReactElement } from 'react';

vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/search'));
// The results fetch in the browser; their own tests cover them. Here: what the page hands them.
vi.mock('@/components/search/search-results', () => ({
  SearchResults: (props: {
    q: string;
    category?: string;
    maxPrice?: number;
    categoryNames: Record<string, string>;
    filters: ReactElement;
  }) => (
    <div data-testid="search-results">
      <p data-testid="props">
        {JSON.stringify({ q: props.q, category: props.category, maxPrice: props.maxPrice })}
      </p>
      <p data-testid="names">{props.categoryNames.sports}</p>
      {props.filters}
    </div>
  ),
}));
const catalog = vi.hoisted(() => ({ fetchCategories: vi.fn(), fetchProducts: vi.fn() }));
vi.mock('@/lib/catalog/server', () => catalog);

beforeEach(() => {
  catalog.fetchCategories.mockReset().mockResolvedValue(categories);
  catalog.fetchProducts
    .mockReset()
    .mockResolvedValue(productPage([productSummary({ categoryKey: 'sports' })], { total: 10 }));
});

function show(element: ReactElement, locale: TestLocale) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
        <ToastProvider>{element}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const args = (locale: string, search: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({ locale }),
  searchParams: Promise.resolve(search),
});

describe.each([
  ['en', 'Sports', '10 products'],
  ['ar', 'رياضة', '10 منتج'],
] as const)('search page (%s)', (locale, sports, count) => {
  const messages = messagesFor(locale);

  it('hands a query and its known filters to the results, with the filter pills', async () => {
    show(
      await SearchPage(
        args(locale, { q: ['  gym gear ', 'ignored'], category: 'sports', price: 'u1000' }),
      ),
      locale,
    );
    expect(screen.getByTestId('props')).toHaveTextContent(
      JSON.stringify({ q: 'gym gear', category: 'sports', maxPrice: 999 }),
    );
    expect(screen.getByTestId('names')).toHaveTextContent(sports);
    expect(screen.getByRole('button', { name: sports })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: messages.catalog.price.u1000 })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(catalog.fetchProducts).not.toHaveBeenCalled();
  });

  it('ignores an unknown category', async () => {
    show(await SearchPage(args(locale, { q: 'gym', category: 'toys' })), locale);
    expect(screen.getByTestId('props')).toHaveTextContent(JSON.stringify({ q: 'gym' }));
    expect(screen.getByRole('button', { name: messages.search.allCategories })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('lists every product without a query, filtered by the pills', async () => {
    show(await SearchPage(args(locale, { q: '   ', category: 'sports' })), locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(messages.search.allTitle);
    expect(screen.getByTestId('result-count')).toHaveTextContent(count);
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.queryByTestId('search-results')).not.toBeInTheDocument();
    expect(catalog.fetchProducts).toHaveBeenCalledWith({
      category: 'sports',
      maxPrice: undefined,
      page: 1,
      pageSize: 12,
    });
  });

  it('is kept out of search engines and titled by the query', async () => {
    await expect(generateMetadata(args(locale, { q: 'gym' }))).resolves.toEqual({
      title: messages.search.title.replace('{q}', 'gym'),
      robots: { index: false, follow: true },
    });
    await expect(generateMetadata(args(locale))).resolves.toEqual({
      title: messages.search.allTitle,
      robots: { index: false, follow: true },
    });
  });
});

describe('search page edges', () => {
  it('is a 404 for an unknown locale', async () => {
    await expect(SearchPage(args('fr'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(generateMetadata(args('fr'))).resolves.toEqual({});
  });

  it('lets a failed catalog call reach the error boundary', async () => {
    catalog.fetchCategories.mockRejectedValue(new Error('down'));
    await expect(SearchPage(args('en', { q: 'gym' }))).rejects.toThrow('down');
  });

  it('has a loading skeleton and an error with retry', () => {
    show(<SearchLoading />, 'en');
    expect(screen.getByTestId('product-grid-skeleton')).toBeInTheDocument();
    show(<SearchError reset={vi.fn()} />, 'en');
    expect(
      screen.getByRole('button', { name: messagesFor('en').common.retry }),
    ).toBeInTheDocument();
  });
});
