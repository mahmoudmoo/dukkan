import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LocaleLayout, { generateMetadata } from './layout';

// next/font only works inside the Next compiler; stub it with the variables it would expose.
vi.mock('../fonts', () => ({
  cairo: { variable: 'font-cairo-var' },
  plexArabic: { variable: 'font-plex-arabic-var' },
}));
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  NextIntlClientProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => `t:${key}`),
  setRequestLocale: vi.fn(),
}));
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));
vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

const render = async (locale: string) =>
  renderToStaticMarkup(
    await LocaleLayout({ children: <p>child</p>, params: Promise.resolve({ locale }) }),
  );

describe('LocaleLayout', () => {
  beforeEach(() => {
    notFound.mockClear();
  });

  it('renders Arabic as rtl with both font variables', async () => {
    const html = await render('ar');
    expect(html).toContain(
      '<html lang="ar" dir="rtl" class="font-cairo-var font-plex-arabic-var">',
    );
    expect(html).toContain('<p>child</p>');
  });

  it('renders English as ltr', async () => {
    expect(await render('en')).toContain('<html lang="en" dir="ltr"');
  });

  it('404s for a locale outside the allow-list', async () => {
    await expect(render('fr')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });
});

describe('generateMetadata', () => {
  it('titles and describes the page in the page language', async () => {
    expect(await generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).toEqual({
      title: { default: 't:meta.title', template: '%s · t:appName' },
      description: 't:meta.description',
    });
  });

  it('returns nothing for an unknown locale', async () => {
    expect(await generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).toEqual({});
  });
});
