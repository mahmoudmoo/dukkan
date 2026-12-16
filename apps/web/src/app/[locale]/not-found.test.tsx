import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import CatchAll from './[...rest]/page';
import NotFound from './not-found';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('NotFound', () => {
  it.each([
    ['en', 'Page not found'],
    ['ar', 'الصفحة مش موجودة'],
  ] as const)('is localized (%s)', (locale, title) => {
    render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en}>
        <NotFound />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/');
  });
});

describe('catch-all route', () => {
  it('triggers the localized 404', () => {
    expect(() => {
      CatchAll();
    }).toThrow('NEXT_NOT_FOUND');
  });
});
