import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, productSummary, searchResponse } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { SearchResponse } from '@dukkan/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { SearchResults } from './search-results';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/search'));

const bottle = productSummary({
  id: 'p-bottle',
  slug: 'steel-water-bottle',
  nameEn: 'Water Bottle',
  nameAr: 'زمزمية',
  categoryKey: 'sports',
});
const mat = productSummary({
  id: 'p-mat',
  slug: 'yoga-mat',
  nameEn: 'Yoga Mat',
  nameAr: 'مات يوجا',
  categoryKey: 'sports',
});

const found = searchResponse([
  { product: bottle, matchPercent: 96, matchedBy: 'both' },
  { product: mat, matchPercent: null, matchedBy: 'words' },
]);

/** Answers `GET /search` with `body`, and records each query string it was asked. */
function answerSearch(...bodies: (SearchResponse | { status: number; code: string })[]) {
  const asked: URLSearchParams[] = [];
  let call = 0;
  server.use(
    http.get(api('/search'), ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      const body = bodies[Math.min(call, bodies.length - 1)];
      call += 1;
      if (body !== undefined && 'status' in body) {
        return HttpResponse.json(
          { error: { code: body.code, message: 'nope', requestId: 'req-1' } },
          { status: body.status },
        );
      }
      return HttpResponse.json(body);
    }),
  );
  return asked;
}

function show(locale: 'en' | 'ar', props: Partial<Parameters<typeof SearchResults>[0]> = {}) {
  return renderWithIntl(
    <SearchResults
      q="gym"
      category={undefined}
      maxPrice={undefined}
      categoryNames={{ sports: locale === 'ar' ? 'رياضة' : 'Sports' }}
      filters={<div data-testid="filters" />}
      {...props}
    />,
    locale,
    { toasts: true },
  );
}

describe.each([
  ['en', en, 'Water Bottle', '96% match', '2 products'],
  ['ar', ar, 'زمزمية', 'تطابق 96%', 'منتجين'],
] as const)('SearchResults (%s)', (locale, messages, bottleName, badge, count) => {
  const t = messages.search;

  it('shows a skeleton, then the results with a match badge only where there is a percent', async () => {
    const asked = answerSearch(found);
    show(locale, { category: 'sports', maxPrice: 999 });
    expect(screen.getByTestId('product-grid-skeleton')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: bottleName })).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('gym');
    expect(screen.getByText(t.semantic)).toBeInTheDocument();
    expect(screen.getByTestId('result-count')).toHaveTextContent(count);
    expect(screen.getByTestId('filters')).toBeInTheDocument();
    const badges = screen.getAllByTestId('match-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent(badge);
    // The badge sits on the first card (the 96% bottle), not on the words-only mat.
    const [first, second] = screen.getAllByRole('article');
    if (first === undefined || second === undefined) throw new Error('expected two cards');
    expect(within(first).getByTestId('match-badge')).toBeInTheDocument();
    expect(within(second).queryByTestId('match-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('degraded-note')).not.toBeInTheDocument();

    expect(asked[0]?.toString()).toBe('q=gym&category=sports&maxPrice=999&limit=24');
  });

  it('says when only word matches are shown, and drops the semantic chip', async () => {
    answerSearch({ ...found, degraded: true });
    show(locale);
    expect(await screen.findByTestId('degraded-note')).toHaveTextContent(t.degraded);
    expect(screen.queryByText(t.semantic)).not.toBeInTheDocument();
  });

  it('offers example searches when nothing matched', async () => {
    answerSearch(searchResponse([]));
    show(locale);
    expect(await screen.findByText(t.empty)).toBeInTheDocument();
    const examples = screen.getByRole('list', { name: t.tryLabel });
    const example = messages.home.tryMeaning.example1;
    expect(within(examples).getByRole('link', { name: example })).toHaveAttribute(
      'href',
      `/search?${new URLSearchParams({ q: example }).toString()}`,
    );
  });

  it('shows an error with a retry that searches again', async () => {
    const user = userEvent.setup();
    answerSearch({ status: 500, code: 'INTERNAL_ERROR' }, found);
    show(locale);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errorTitle);
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('link', { name: bottleName })).toBeInTheDocument();
  });

  it('asks the shopper to wait when searching too fast', async () => {
    answerSearch({ status: 429, code: 'RATE_LIMITED' });
    show(locale);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.rateLimited);
  });
});
