import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { messagesFor, type TestLocale } from '@/test/server-intl';

import EditProductPage, { generateMetadata as editMetadata } from './[id]/page';
import NewProductPage, { generateMetadata as newMetadata } from './new/page';
import AdminProductsPage, { generateMetadata as listMetadata } from './page';

import type { ReactElement } from 'react';

const loader = vi.hoisted(() => ({ loadCategoryOptions: vi.fn() }));

vi.mock('@/lib/admin/category-options', () => loader);
vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/components/admin/products/products-view', () => ({
  ProductsView: ({ categories }: { categories: unknown }) => (
    <p data-testid="view">{JSON.stringify(categories)}</p>
  ),
}));
vi.mock('@/components/admin/products/product-form', () => ({
  ProductForm: ({ categories }: { categories: unknown }) => (
    <p data-testid="form">{JSON.stringify(categories)}</p>
  ),
}));
vi.mock('@/components/admin/products/product-editor', () => ({
  ProductEditor: ({ id }: { id: string }) => <p data-testid="editor">{id}</p>,
}));

const ID = 'clmat000000000000000001';
const options = [{ key: 'sports', name: 'Sports' }];

function show(element: ReactElement, locale: TestLocale) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  loader.loadCategoryOptions.mockReset().mockResolvedValue(options);
});

describe.each(['en', 'ar'] as const)('admin product pages (%s)', (locale) => {
  const t = messagesFor(locale).admin.products;
  const params = Promise.resolve({ locale });

  it('hands the list its categories in the page language', async () => {
    show(await AdminProductsPage({ params }), locale);
    expect(screen.getByTestId('view')).toHaveTextContent(JSON.stringify(options));
    expect(loader.loadCategoryOptions).toHaveBeenCalledWith(locale);
    await expect(listMetadata({ params })).resolves.toEqual({ title: t.metaTitle });
  });

  it('still shows the list when the categories cannot be read', async () => {
    loader.loadCategoryOptions.mockResolvedValue(null);
    show(await AdminProductsPage({ params }), locale);
    expect(screen.getByTestId('view')).toHaveTextContent('[]');
  });

  it('shows the new-product form, or an error without categories', async () => {
    show(await NewProductPage({ params }), locale);
    expect(screen.getByTestId('form')).toHaveTextContent('sports');
    await expect(newMetadata({ params })).resolves.toEqual({ title: t.form.newTitle });

    loader.loadCategoryOptions.mockResolvedValue(null);
    show(await NewProductPage({ params }), locale);
    expect(screen.getByRole('alert')).toHaveTextContent(t.loadError);
  });

  it('shows the editor for a product id, or an error without categories', async () => {
    const editParams = Promise.resolve({ locale, id: ID });
    show(await EditProductPage({ params: editParams }), locale);
    expect(screen.getByTestId('editor')).toHaveTextContent(ID);
    await expect(editMetadata({ params: editParams })).resolves.toEqual({
      title: t.form.editTitle,
    });

    loader.loadCategoryOptions.mockResolvedValue(null);
    show(await EditProductPage({ params: editParams }), locale);
    expect(screen.getByRole('alert')).toHaveTextContent(t.loadError);
  });
});

describe('admin product pages that do not exist', () => {
  it.each([
    ['list', () => AdminProductsPage({ params: Promise.resolve({ locale: 'fr' }) })],
    ['new', () => NewProductPage({ params: Promise.resolve({ locale: 'fr' }) })],
    [
      'edit, unknown locale',
      () => EditProductPage({ params: Promise.resolve({ locale: 'fr', id: ID }) }),
    ],
    [
      'edit, malformed id',
      () => EditProductPage({ params: Promise.resolve({ locale: 'en', id: '../x' }) }),
    ],
  ])('%s answers 404', async (_name, page) => {
    await expect(page()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(loader.loadCategoryOptions).not.toHaveBeenCalled();
  });

  it.each([
    ['list', () => listMetadata({ params: Promise.resolve({ locale: 'fr' }) })],
    ['new', () => newMetadata({ params: Promise.resolve({ locale: 'fr' }) })],
    ['edit', () => editMetadata({ params: Promise.resolve({ locale: 'fr', id: ID }) })],
  ])('%s has no metadata for an unknown locale', async (_name, metadata) => {
    await expect(metadata()).resolves.toEqual({});
  });
});
