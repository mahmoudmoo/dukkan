import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';

import { getSiteUrl } from '@/lib/site-url';
import { messagesFor, type TestLocale } from '@/test/server-intl';

import HomePage, { generateMetadata } from './page';

import type { ReactElement } from 'react';

const setRequestLocale = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', async () => ({
  ...(await import('@/test/server-intl')).serverIntl(),
  setRequestLocale,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());
// The data sections are async server components with their own tests (home-sections).
vi.mock('@/components/catalog/home-sections', () => ({
  HomeCategories: () => <p>categories section</p>,
  FeaturedProducts: ({ locale }: { locale: string }) => <p>featured section {locale}</p>,
}));

async function renderPage(locale: TestLocale) {
  // React cannot render async server components in jsdom, so await the page and render its tree.
  const element = (await HomePage({ params: Promise.resolve({ locale }) })) as ReactElement;
  return render(
    <NextIntlClientProvider locale={locale} messages={messagesFor(locale)}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe.each(['en', 'ar'] as const)('HomePage (%s)', (locale) => {
  const t = messagesFor(locale).home;

  it('has one H1, the hero copy and its two calls to action', async () => {
    await renderPage(locale);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.hero.title);
    expect(screen.getByText(t.hero.subtitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.hero.ask })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('link', { name: t.hero.browse })).toHaveAttribute('href', '/search');
    // Header, footer and <main> come from the store layout, not from the page.
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(setRequestLocale).toHaveBeenCalledWith(locale);
  });

  it('loads the hero photo first', async () => {
    const { container } = await renderPage(locale);
    const hero = container.querySelector('[data-testid="hero-image"]');
    expect(hero).toHaveAttribute('fetchpriority', 'high');
    expect(hero).toHaveAttribute('loading', 'eager');
  });

  it('links the occasion cards to their categories', async () => {
    await renderPage(locale);
    const worlds = screen.getByRole('navigation', { name: t.worlds.label });
    const links = within(worlds).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/c/sports', '/c/home']);
    expect(links[0]).toHaveTextContent(t.worlds.gymTitle);
  });

  it('turns each "search by meaning" example into a search', async () => {
    await renderPage(locale);
    const example = t.tryMeaning.example1;
    expect(screen.getByRole('link', { name: example })).toHaveAttribute(
      'href',
      `/search?${new URLSearchParams({ q: example }).toString()}`,
    );
  });

  it('streams the categories and featured products under their headings', async () => {
    await renderPage(locale);
    expect(screen.getByRole('heading', { name: t.featured })).toBeInTheDocument();
    expect(screen.getByText(`featured section ${locale}`)).toBeInTheDocument();
    expect(screen.getByText('categories section')).toBeInTheDocument();
  });
});

describe('HomePage', () => {
  it('404s for a locale outside the allow-list', async () => {
    await expect(HomePage({ params: Promise.resolve({ locale: 'fr' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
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
        images: [{ url: `${site}/store/ba.jpg` }],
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
