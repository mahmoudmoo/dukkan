import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { PriceFilterPills } from './price-filter-pills';

vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/c/sports'),
);

beforeEach(() => {
  router.replace.mockClear();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('PriceFilterPills (%s)', (locale, messages) => {
  const t = messages.catalog.price;

  it('marks the current filter as pressed', () => {
    renderWithIntl(<PriceFilterPills value="u1000" />, locale);
    expect(screen.getByRole('group', { name: t.label })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.u1000 })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: t.any })).toHaveAttribute('aria-pressed', 'false');
  });

  it('puts a new filter in the URL, and drops it for "any price"', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<PriceFilterPills value="any" />, locale);
    await user.click(screen.getByRole('button', { name: t.u2000 }));
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/c/sports', query: { price: 'u2000' } },
      { scroll: false },
    );
    rerender(<PriceFilterPills value="u2000" />);
    await user.click(screen.getByRole('button', { name: t.any }));
    expect(router.replace).toHaveBeenLastCalledWith('/c/sports', { scroll: false });
  });

  it('keeps the other URL parameters it is given', async () => {
    const user = userEvent.setup();
    const keep = { q: 'gym', category: 'sports' };
    const { rerender } = renderWithIntl(<PriceFilterPills value="any" keep={keep} />, locale);
    await user.click(screen.getByRole('button', { name: t.u1000 }));
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/c/sports', query: { q: 'gym', category: 'sports', price: 'u1000' } },
      { scroll: false },
    );
    rerender(<PriceFilterPills value="u1000" keep={keep} />);
    await user.click(screen.getByRole('button', { name: t.any }));
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/c/sports', query: keep },
      { scroll: false },
    );
  });

  it('does nothing when the current filter is clicked again', async () => {
    const user = userEvent.setup();
    renderWithIntl(<PriceFilterPills value="any" />, locale);
    await user.click(screen.getByRole('button', { name: t.any }));
    expect(router.replace).not.toHaveBeenCalled();
  });
});
