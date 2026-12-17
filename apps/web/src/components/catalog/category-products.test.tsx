import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, productPage, productSummary } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CategoryProducts } from './category-products';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

const first = productPage([productSummary()], { page: 1, totalPages: 2, total: 2 });
const second = productPage([productSummary({ id: 'p2', slug: 'mat', nameEn: 'Yoga Mat' })], {
  page: 2,
  totalPages: 2,
  total: 2,
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('CategoryProducts (%s)', (locale, messages) => {
  const t = messages.catalog;

  it('loads the next page and hides "Load more" on the last one', async () => {
    const user = userEvent.setup();
    let seen = '';
    server.use(
      http.get(api('/products'), ({ request }) => {
        seen = new URL(request.url).search;
        return HttpResponse.json(second);
      }),
    );
    renderWithIntl(
      <CategoryProducts category="sports" maxPrice={999} firstPage={first} categoryNames={{}} />,
      locale,
      { toasts: true },
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: t.loadMore }));
    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });
    expect(seen).toBe('?category=sports&maxPrice=999&page=2&pageSize=12');
    expect(screen.queryByRole('button', { name: t.loadMore })).not.toBeInTheDocument();
  });

  it('shows an error with a retry when the next page fails', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(api('/products'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 })
          : HttpResponse.json(second);
      }),
    );
    renderWithIntl(
      <CategoryProducts
        category="sports"
        maxPrice={undefined}
        firstPage={first}
        categoryNames={{}}
      />,
      locale,
      { toasts: true },
    );
    await user.click(screen.getByRole('button', { name: t.loadMore }));
    expect(await screen.findByRole('alert')).toHaveTextContent(t.loadMoreError);
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });
  });

  it.each([
    [undefined, t.empty],
    [999, t.emptyFiltered],
  ])('says so when there are no products (maxPrice %s)', (maxPrice, text) => {
    renderWithIntl(
      <CategoryProducts
        category="sports"
        maxPrice={maxPrice}
        firstPage={productPage([])}
        categoryNames={{}}
      />,
      locale,
      { toasts: true },
    );
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
