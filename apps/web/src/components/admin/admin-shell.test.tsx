import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { AdminShell, isActive } from './admin-shell';

let pathname = '/admin/products';
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

describe('isActive', () => {
  it('marks Overview only on its own page', () => {
    expect(isActive('/admin', '/admin')).toBe(true);
    expect(isActive('/admin/orders', '/admin')).toBe(false);
  });

  it('marks a section on its page and its sub-pages, not look-alikes', () => {
    expect(isActive('/admin/orders', '/admin/orders')).toBe(true);
    expect(isActive('/admin/orders/o-1', '/admin/orders')).toBe(true);
    expect(isActive('/admin/orders-archive', '/admin/orders')).toBe(false);
  });
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('AdminShell (%s)', (locale, messages) => {
  const t = messages.admin;

  it('shows the sidebar with the current section and the page in main', () => {
    pathname = '/admin/products';
    renderWithIntl(
      <AdminShell>
        <h1>Page</h1>
      </AdminShell>,
      locale,
    );
    const nav = screen.getByRole('navigation', { name: t.navLabel });
    expect(within(nav).getByRole('link', { name: t.nav.overview })).toHaveAttribute(
      'href',
      '/admin',
    );
    expect(within(nav).getByRole('link', { name: t.nav.overview })).not.toHaveAttribute(
      'aria-current',
    );
    expect(within(nav).getByRole('link', { name: t.nav.products })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: t.nav.orders })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
    expect(within(nav).getByRole('link', { name: t.viewStore })).toHaveAttribute('href', '/');
    expect(
      within(nav).getByRole('button', { name: locale === 'en' ? 'عربي' : 'English' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('heading', { name: 'Page' }),
    ).toBeInTheDocument();
  });
});
