import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import { LanguageSwitcher } from './language-switcher';

const replace = vi.fn();
let search = '';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/search',
  useRouter: () => ({ replace }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    replace.mockClear();
    search = '';
  });

  it('shows the other language by its own name (English page -> عربي)', () => {
    renderWithIntl(<LanguageSwitcher />, 'en');
    const button = screen.getByRole('button', { name: 'عربي' });
    expect(button).toHaveAttribute('lang', 'ar');
  });

  it('shows English on an Arabic page', () => {
    renderWithIntl(<LanguageSwitcher />, 'ar');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en');
  });

  it('switches locale and keeps the current path', async () => {
    renderWithIntl(<LanguageSwitcher />, 'en');
    await userEvent.setup().click(screen.getByRole('button'));
    expect(replace).toHaveBeenCalledWith('/search', { locale: 'ar' });
  });

  it('can take the header look without changing what it does', async () => {
    renderWithIntl(<LanguageSwitcher appearance="header" />, 'ar');
    const button = screen.getByRole('button', { name: 'English' });
    expect(button).toHaveClass('text-accent-yellow');
    await userEvent.setup().click(button);
    expect(replace).toHaveBeenCalledWith('/search', { locale: 'en' });
  });

  it('keeps the query string too', async () => {
    search = 'status=active';
    renderWithIntl(<LanguageSwitcher />, 'ar');
    await userEvent.setup().click(screen.getByRole('button'));
    expect(replace).toHaveBeenCalledWith('/search?status=active', { locale: 'en' });
  });
});
