import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import ar from '../../../../messages/ar.json';
import en from '../../../../messages/en.json';
import StoreLayout from './layout';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());

async function renderLayout(locale: 'en' | 'ar', requested: string = locale) {
  const element = await StoreLayout({
    children: <h1>Page</h1>,
    params: Promise.resolve({ locale: requested }),
  });
  // The layout holds the assistant, which shows toasts (they come from the [locale] layout).
  return renderWithIntl(element, locale, { toasts: true });
}

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('StoreLayout (%s)', (locale, messages) => {
  it('frames the page with a skip link, the header, main and the footer', async () => {
    await renderLayout(locale);
    expect(screen.getByRole('link', { name: messages.common.skipToContent })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { name: 'Page' }),
    );
    expect(screen.getByRole('contentinfo')).toHaveTextContent(messages.store.footer.tagline);
    expect(screen.getByRole('contentinfo')).toHaveTextContent(String(new Date().getFullYear()));
    expect(screen.getByRole('button', { name: messages.assistant.launcher })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    );
  });
});

describe('StoreLayout with an unknown locale', () => {
  it('falls back to the default language (the page itself answers 404)', async () => {
    await renderLayout('ar', 'fr');
    expect(screen.getByRole('link', { name: ar.common.skipToContent })).toBeInTheDocument();
  });
});
