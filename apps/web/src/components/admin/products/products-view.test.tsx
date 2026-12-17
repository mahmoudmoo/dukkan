import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { refreshStoreCatalog } from '@/lib/catalog/refresh';
import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminProduct, AdminProductPage } from '@dukkan/shared';

import ar from '../../../../messages/ar.json';
import en from '../../../../messages/en.json';
import { ProductsView, REINDEX_COOLDOWN_MS } from './products-view';

vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/admin/products'),
);
vi.mock('@/lib/catalog/refresh', () => ({
  refreshStoreCatalog: vi.fn(() => Promise.resolve(true)),
}));

const categories = [
  { key: 'sports', name: 'Sports' },
  { key: 'home', name: 'Home' },
];

function adminProduct(overrides: Partial<AdminProduct> = {}): AdminProduct {
  return {
    id: 'clmat000000000000000001',
    slug: 'yoga-mat',
    nameAr: 'سجادة يوجا',
    nameEn: 'Yoga Mat',
    descriptionAr: 'سجادة مريحة',
    descriptionEn: 'A comfortable mat',
    categoryKey: 'sports',
    priceEgp: 450,
    compareAtPriceEgp: 600,
    discountPercent: 25,
    stock: 12,
    imageUrl: '/seed/mat.jpg',
    active: true,
    embeddingStatus: 'INDEXED',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function pageOf(items: AdminProduct[], extra: Partial<AdminProductPage> = {}): AdminProductPage {
  return { items, page: 1, pageSize: 20, total: items.length, totalPages: 1, ...extra };
}

/** Answers the list with `answer(callNumber, url)` and counts the calls. */
function serveList(answer: (call: number, url: URL) => AdminProductPage) {
  const calls: URL[] = [];
  server.use(
    http.get(api('/admin/products'), ({ request }) => {
      const url = new URL(request.url);
      calls.push(url);
      return HttpResponse.json(answer(calls.length, url));
    }),
  );
  return calls;
}

const rows = () => screen.getAllByTestId('admin-product-row');

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(refreshStoreCatalog).mockClear();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ProductsView (%s)', (locale, messages) => {
  const t = messages.admin.products;

  it('lists each product with both names, price, stock level, switch and index chip', async () => {
    serveList(() =>
      pageOf([
        adminProduct(),
        adminProduct({
          id: 'cllamp00000000000000001',
          slug: 'desk-lamp',
          nameEn: 'Desk Lamp',
          nameAr: 'أباجورة',
          categoryKey: 'home',
          compareAtPriceEgp: null,
          stock: 2,
          active: false,
          embeddingStatus: 'PENDING',
        }),
        adminProduct({
          id: 'clmug000000000000000001',
          slug: 'mug',
          nameEn: 'Mug',
          nameAr: 'مج',
          categoryKey: 'gone',
          stock: 0,
          embeddingStatus: 'FAILED',
        }),
      ]),
    );
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    expect(await screen.findByRole('region', { name: t.tableLabel })).toBeInTheDocument();
    const [mat, lamp, mug] = rows();
    if (mat === undefined || lamp === undefined || mug === undefined) throw new Error('rows');
    const [first, second] =
      locale === 'ar' ? ['سجادة يوجا', 'Yoga Mat'] : ['Yoga Mat', 'سجادة يوجا'];
    expect(within(mat).getByText(first)).toHaveClass('font-semibold');
    expect(within(mat).getByText(second)).toHaveClass('text-xs');
    expect(within(mat).getByText('Sports')).toBeInTheDocument();
    expect(within(mat).getByText(t.oldPrice, { exact: false })).toBeInTheDocument();
    expect(within(mug).getByText('gone')).toBeInTheDocument();

    expect(within(mat).getByText('12').closest('[data-stock-level]')).toHaveAttribute(
      'data-stock-level',
      'ok',
    );
    expect(within(lamp).getByText(t.stockLow).closest('[data-stock-level]')).toHaveClass(
      'text-warning',
    );
    expect(within(mug).getByText(t.stockOut).closest('[data-stock-level]')).toHaveClass(
      'text-danger',
    );

    expect(within(mat).getByTestId('index-status')).toHaveTextContent(t.status.indexed);
    expect(within(lamp).getByTestId('index-status')).toHaveTextContent(t.status.indexing);
    expect(within(mug).getByTestId('index-status')).toHaveTextContent(t.status.failed);
    expect(within(mug).getByRole('button', { name: /mug|مج/i })).toBeInTheDocument();
    expect(within(mat).queryByRole('button')).not.toBeInTheDocument();

    expect(within(mat).getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(within(lamp).getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    expect(within(mat).getByRole('link', { name: (name) => name.includes(first) })).toHaveAttribute(
      'href',
      '/admin/products/clmat000000000000000001',
    );
    expect(screen.getByRole('link', { name: t.addProduct })).toHaveAttribute(
      'href',
      '/admin/products/new',
    );
    expect(screen.getByText(t.indexHelp)).toBeInTheDocument();
  });

  it('shows the empty state, and a no-match state for a search', async () => {
    const calls = serveList(() => pageOf([]));
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    expect(await screen.findByText(t.empty)).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: t.searchLabel }), ' lamp ');
    await user.click(screen.getByRole('button', { name: t.searchSubmit }));

    expect(await screen.findByText(t.noMatches.replace('{query}', 'lamp'))).toBeInTheDocument();
    expect(calls.at(-1)?.searchParams.get('query')).toBe('lamp');
    expect(calls.at(-1)?.searchParams.get('page')).toBe('1');

    await user.click(screen.getByRole('button', { name: t.clearSearch }));
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
    expect(calls.at(-1)?.searchParams.has('query')).toBe(false);
  });

  it('shows an error with a retry when the list cannot load', async () => {
    let fail = true;
    server.use(
      http.get(api('/admin/products'), () =>
        fail
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(pageOf([adminProduct()])),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    expect(await screen.findByRole('alert')).toHaveTextContent(t.loadError);
    fail = false;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findAllByTestId('admin-product-row')).toHaveLength(1);
  });

  it('pages through the products', async () => {
    const calls = serveList((_call, url) =>
      pageOf([adminProduct({ nameEn: `Item ${url.searchParams.get('page') ?? ''}` })], {
        page: Number(url.searchParams.get('page')),
        total: 25,
        totalPages: 2,
      }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    const nav = await screen.findByRole('navigation', { name: t.pagination });
    expect(within(nav).getByRole('button', { name: t.previous })).toBeDisabled();
    await user.click(within(nav).getByRole('button', { name: t.next }));

    await waitFor(() => {
      expect(within(nav).getByRole('button', { name: t.next })).toBeDisabled();
    });
    expect(calls.at(-1)?.searchParams.get('page')).toBe('2');
    expect(nav).toHaveTextContent(t.pageOf.replace('{page}', '2').replace('{total}', '2'));
  });

  it('hides or shows a product with its switch', async () => {
    serveList(() => pageOf([adminProduct()]));
    let patched: unknown;
    server.use(
      http.patch(api('/admin/products/clmat000000000000000001'), async ({ request }) => {
        patched = await request.json();
        return HttpResponse.json(adminProduct({ active: false, embeddingStatus: 'PENDING' }));
      }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    await user.click(await screen.findByRole('switch'));

    await waitFor(() => {
      expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    });
    expect(patched).toEqual({ active: false });
    const name = locale === 'ar' ? 'سجادة يوجا' : 'Yoga Mat';
    expect(await screen.findByText(t.hidden.replace('{name}', name))).toBeInTheDocument();
    // The store drops its cached catalog, so the product leaves it on the next visit.
    expect(refreshStoreCatalog).toHaveBeenCalledOnce();
  });

  it('says so when the switch fails', async () => {
    serveList(() => pageOf([adminProduct()]));
    server.use(
      http.patch(api('/admin/products/clmat000000000000000001'), () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r1' } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, locale, { toasts: true });

    await user.click(await screen.findByRole('switch'));

    const name = locale === 'ar' ? 'سجادة يوجا' : 'Yoga Mat';
    expect(await screen.findByText(t.toggleFailed.replace('{name}', name))).toBeInTheDocument();
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(refreshStoreCatalog).not.toHaveBeenCalled();
  });
});

describe('ProductsView index polling', () => {
  it('asks again every 3 s while a row is indexing, and stops once none is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveList((call) =>
      pageOf([adminProduct({ embeddingStatus: call < 3 ? 'PENDING' : 'INDEXED' })]),
    );
    renderWithIntl(<ProductsView categories={categories} />, 'en', { toasts: true });

    expect(await screen.findByText('Indexing…')).toBeInTheDocument();
    expect(calls).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(3000));
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(await screen.findByText('Indexed')).toBeInTheDocument();
    expect(calls).toHaveLength(3);

    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(calls).toHaveLength(3);
  });

  it('gives up after a minute of indexing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveList(() => pageOf([adminProduct({ embeddingStatus: 'PENDING' })]));
    renderWithIntl(<ProductsView categories={categories} />, 'en', { toasts: true });
    expect(await screen.findByText('Indexing…')).toBeInTheDocument();

    for (let second = 0; second < 66; second += 3) {
      await act(() => vi.advanceTimersByTimeAsync(3000));
    }
    const settled = calls.length;
    expect(settled).toBeGreaterThanOrEqual(19);
    expect(settled).toBeLessThanOrEqual(22);

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(calls).toHaveLength(settled);
    expect(screen.getByText('Indexing…')).toBeInTheDocument();
  });
});

describe('ProductsView reindexing', () => {
  it('retries a failed row through reindex, then waits a minute before allowing another', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reindexed = 0;
    const calls = serveList((call) =>
      pageOf([adminProduct({ embeddingStatus: call < 3 ? 'FAILED' : 'INDEXED' })]),
    );
    server.use(
      http.post(api('/admin/products/reindex'), () => {
        reindexed += 1;
        return HttpResponse.json({ queued: 1 }, { status: 202 });
      }),
    );
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    renderWithIntl(<ProductsView categories={categories} />, 'en', { toasts: true });

    await user.click(await screen.findByRole('button', { name: 'Retry indexing Yoga Mat' }));

    expect(reindexed).toBe(1);
    expect(await screen.findByText('Re-indexing 1 product for search.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Re-index all/ })).toBeDisabled();
    // The FAILED row is still polled until it is done, although no row is PENDING.
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(await screen.findByText('Indexed')).toBeInTheDocument();
    expect(calls.length).toBeGreaterThanOrEqual(3);

    await act(() => vi.advanceTimersByTimeAsync(REINDEX_COOLDOWN_MS));
    expect(screen.getByRole('button', { name: /Re-index all/ })).toBeEnabled();
  });

  it('says when every product is already indexed, and when reindexing is too soon', async () => {
    serveList(() => pageOf([adminProduct()]));
    const answers = [
      HttpResponse.json({ queued: 0 }, { status: 202 }),
      HttpResponse.json(
        { error: { code: 'TOO_MANY_REQUESTS', message: 'x', requestId: 'r1' } },
        { status: 429 },
      ),
    ];
    server.use(http.post(api('/admin/products/reindex'), () => answers.shift()));
    const user = userEvent.setup();
    const view = renderWithIntl(<ProductsView categories={categories} />, 'en', {
      toasts: true,
    });

    await user.click(await screen.findByRole('button', { name: /Re-index all/ }));
    expect(await screen.findByText('Every product is already indexed.')).toBeInTheDocument();

    // A new page load forgets the cooldown, but the API still answers 429.
    view.unmount();
    renderWithIntl(<ProductsView categories={categories} />, 'en', { toasts: true });
    await user.click(await screen.findByRole('button', { name: /Re-index all/ }));
    expect(
      await screen.findByText('You can re-index once a minute. Try again shortly.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Re-index all/ })).toBeDisabled();
  });

  it('lets the admin try again at once when reindexing fails for another reason', async () => {
    serveList(() => pageOf([adminProduct()]));
    server.use(
      http.post(api('/admin/products/reindex'), () => new HttpResponse(null, { status: 500 })),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductsView categories={categories} />, 'ar', { toasts: true });

    await user.click(await screen.findByRole('button', { name: /فهرس الكل/ }));

    expect(await screen.findByText(ar.admin.products.reindexFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /فهرس الكل/ })).toBeEnabled();
  });
});
