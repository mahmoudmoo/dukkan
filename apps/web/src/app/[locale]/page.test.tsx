import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { getSiteUrl } from '@/lib/site-url';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import CatchAll from './[...rest]/page';
import NotFound from './not-found';
import HomePage, { generateMetadata, generateStaticParams } from './page';

import type { ReactElement } from 'react';

type Locale = 'en' | 'ar';
const messagesFor = (locale: Locale) => (locale === 'ar' ? ar : en);

/** Resolves keys from the real message files (dotted paths, as next-intl does). */
function resolve(locale: Locale, namespace: string, key: string): string {
  let node: unknown = messagesFor(locale);
  for (const part of [...namespace.split('.'), ...key.split('.')]) {
    // eslint-disable-next-line security/detect-object-injection -- test helper walking the message tree
    node = (node as Record<string, unknown>)[part];
  }
  return node as string;
}

// The server-side `getTranslations` resolves keys from the real message files, so the page is
// rendered with the copy users will see.
let currentLocale: Locale = 'en';
const setRequestLocale = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', () => ({
  setRequestLocale,
  getTranslations: (arg: string | { locale: Locale; namespace: string }) => {
    const { locale, namespace } =
      typeof arg === 'string' ? { locale: currentLocale, namespace: arg } : arg;
    return Promise.resolve((key: string) => resolve(locale, namespace, key));
  },
}));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

async function renderPage(locale: Locale) {
  currentLocale = locale;
  // React cannot render async server components in jsdom, so await the page and render its tree.
  const element = (await HomePage({ params: Promise.resolve({ locale }) })) as ReactElement;
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe('HomePage', () => {
  it('renders the English placeholder with one H1 and a switch to Arabic', async () => {
    await renderPage('en');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dukkan — coming soon');
    expect(screen.getByText(en.home.subtitle)).toBeInTheDocument();
    expect(screen.getByRole('banner')).toHaveTextContent('Dukkan');
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'العربية' })).toHaveAttribute('lang', 'ar');
    expect(setRequestLocale).toHaveBeenCalledWith('en');
  });

  it('renders the Arabic placeholder with a switch to English', async () => {
    await renderPage('ar');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('دكّان — قريبًا');
    expect(screen.getByRole('banner')).toHaveTextContent('دكّان');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en');
  });

  it('404s for a locale outside the allow-list', async () => {
    await expect(HomePage({ params: Promise.resolve({ locale: 'fr' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});

describe('generateStaticParams', () => {
  it('pre-renders the page for every locale', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'ar' }, { locale: 'en' }]);
  });
});

describe('generateMetadata', () => {
  it.each(['en', 'ar'] as const)(
    'localizes title, description, hreflang and Open Graph (%s)',
    async (locale) => {
      const metadata = await generateMetadata({ params: Promise.resolve({ locale }) });
      const site = getSiteUrl();
      expect(metadata.title).toEqual({ absolute: messagesFor(locale).home.meta.title });
      expect(metadata.description).toBe(messagesFor(locale).home.meta.description);
      expect(metadata.alternates).toEqual({
        canonical: `${site}/${locale}`,
        languages: { ar: `${site}/ar`, en: `${site}/en`, 'x-default': `${site}/ar` },
      });
      expect(metadata.openGraph).toMatchObject({
        type: 'website',
        url: `${site}/${locale}`,
        locale: locale === 'ar' ? 'ar_EG' : 'en_US',
        alternateLocale: locale === 'ar' ? 'en_US' : 'ar_EG',
      });
      expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });
    },
  );

  it('returns nothing for an unknown locale', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).resolves.toEqual(
      {},
    );
  });
});

describe('NotFound', () => {
  it.each([
    ['en', 'Page not found'],
    ['ar', 'الصفحة مش موجودة'],
  ] as const)('is localized (%s)', (locale, title) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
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
