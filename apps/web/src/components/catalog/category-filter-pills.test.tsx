import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CategoryFilterPills } from './category-filter-pills';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/search'));

beforeEach(() => {
  router.replace.mockClear();
});

describe.each([
  ['en', en, 'Sports', 'Home'],
  ['ar', ar, 'رياضة', 'البيت'],
] as const)('CategoryFilterPills (%s)', (locale, messages, sports, home) => {
  const t = messages.search;
  const options = [
    { key: 'sports', name: sports },
    { key: 'home', name: home },
  ];

  it('shows All and every category, with the current one pressed', () => {
    renderWithIntl(<CategoryFilterPills value="sports" options={options} />, locale);
    expect(screen.getByRole('group', { name: t.categoryLabel })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.allCategories })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: sports })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: home })).toHaveAttribute('aria-pressed', 'false');
  });

  it('puts the category in the URL next to the query, and drops it for All', async () => {
    const user = userEvent.setup();
    const keep = { q: 'gym', price: 'u1000' };
    const { rerender } = renderWithIntl(
      <CategoryFilterPills value={undefined} options={options} keep={keep} />,
      locale,
    );
    await user.click(screen.getByRole('button', { name: home }));
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/search', query: { q: 'gym', price: 'u1000', category: 'home' } },
      { scroll: false },
    );
    rerender(<CategoryFilterPills value="home" options={options} keep={keep} />);
    await user.click(screen.getByRole('button', { name: t.allCategories }));
    expect(router.replace).toHaveBeenLastCalledWith(
      { pathname: '/search', query: keep },
      { scroll: false },
    );
  });

  it('gives the bare path when no parameter is left, and ignores the current pill', async () => {
    const user = userEvent.setup();
    renderWithIntl(<CategoryFilterPills value="home" options={options} />, locale);
    await user.click(screen.getByRole('button', { name: home }));
    expect(router.replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.allCategories }));
    expect(router.replace).toHaveBeenLastCalledWith('/search', { scroll: false });
  });
});
