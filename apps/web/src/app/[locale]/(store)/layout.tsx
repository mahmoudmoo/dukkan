import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { AssistantDrawer } from '@/components/assistant/assistant-drawer';
import { AssistantLauncher } from '@/components/assistant/assistant-launcher';
import { AssistantProvider } from '@/components/assistant/assistant-provider';
import { StoreFooter } from '@/components/store/store-footer';
import { StoreHeader } from '@/components/store/store-header';
import { routing } from '@/i18n/routing';

import type { ReactNode } from 'react';

/**
 * The storefront frame (prototype `s-*` screens): promo strip, sticky header with search and
 * category bar, the page in a 1240 px column, and the footer., plus the floating "Ask the
 * assistant" button and its chat drawer, which keep the conversation across store pages.
 */
export default async function StoreLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ locale: string }> }>) {
  const { locale: requested } = await params;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  // Static rendering: every layout and page of a segment sets the locale (next-intl), or the
  // home page turns dynamic.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see the same call in page.tsx
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'common' });

  return (
    <AssistantProvider>
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="focus:bg-accent-yellow focus:text-indigo sr-only z-50 focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:rounded-lg focus:px-4 focus:py-2 focus:font-bold"
        >
          {t('skipToContent')}
        </a>
        <StoreHeader />
        <main
          id="main"
          className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-8 px-6 pt-6 pb-16"
        >
          {children}
        </main>
        <StoreFooter />
      </div>
      <AssistantLauncher />
      <AssistantDrawer />
    </AssistantProvider>
  );
}
