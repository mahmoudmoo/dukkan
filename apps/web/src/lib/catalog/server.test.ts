import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { categories, productDetail, productPage, productSummary } from '@/test/fixtures';
import { TEST_API_URL } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

import { CATALOG_CACHE_TAG } from './cache-tag';
import {
  CatalogUnavailableError,
  fetchCategories,
  fetchProduct,
  fetchProducts,
  fetchSimilarProducts,
} from './server';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', TEST_API_URL);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('catalog server reads', () => {
  it('caches each read for a minute under the catalog tag, so an admin save can drop it', async () => {
    server.use(http.get(`${TEST_API_URL}/categories`, () => HttpResponse.json(categories)));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await fetchCategories();
    expect(fetchSpy).toHaveBeenCalledWith(
      `${TEST_API_URL}/categories`,
      expect.objectContaining({ next: { revalidate: 60, tags: [CATALOG_CACHE_TAG] } }),
    );
    fetchSpy.mockRestore();
  });

  it('reads and validates the categories', async () => {
    server.use(http.get(`${TEST_API_URL}/categories`, () => HttpResponse.json(categories)));
    await expect(fetchCategories()).resolves.toEqual(categories);
  });

  it('sends the filters as the query string', async () => {
    let seen = '';
    server.use(
      http.get(`${TEST_API_URL}/products`, ({ request }) => {
        seen = new URL(request.url).search;
        return HttpResponse.json(productPage([productSummary()]));
      }),
    );
    const page = await fetchProducts({ category: 'sports', maxPrice: 999, page: 1 });
    expect(seen).toBe('?category=sports&maxPrice=999&page=1');
    expect(page.items).toHaveLength(1);
  });

  it('reads one product, and null for a 404', async () => {
    server.use(
      http.get(`${TEST_API_URL}/products/:slug`, ({ params }) =>
        params.slug === 'sport-buds-pro'
          ? HttpResponse.json(productDetail())
          : HttpResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 }),
      ),
    );
    await expect(fetchProduct('sport-buds-pro')).resolves.toMatchObject({ slug: 'sport-buds-pro' });
    await expect(fetchProduct('gone')).resolves.toBeNull();
  });

  it('reads the similar products of a slug, and null for a 404', async () => {
    let seen = '';
    server.use(
      http.get(`${TEST_API_URL}/products/:slug/similar`, ({ params, request }) => {
        seen = new URL(request.url).search;
        return params.slug === 'yoga-mat'
          ? HttpResponse.json({ items: [productSummary()], basis: 'meaning' })
          : HttpResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
      }),
    );
    await expect(fetchSimilarProducts('yoga-mat', 4)).resolves.toEqual([productSummary()]);
    expect(seen).toBe('?limit=4');
    await expect(fetchSimilarProducts('gone', 4)).resolves.toBeNull();
  });

  it('fails loudly on an API error or an unexpected body', async () => {
    server.use(
      http.get(`${TEST_API_URL}/categories`, () => new HttpResponse(null, { status: 503 })),
      http.get(`${TEST_API_URL}/products`, () => HttpResponse.json({ items: 'nope' })),
    );
    await expect(fetchCategories()).rejects.toBeInstanceOf(CatalogUnavailableError);
    await expect(fetchProducts({})).rejects.toMatchObject({ status: 502 });
  });
});
