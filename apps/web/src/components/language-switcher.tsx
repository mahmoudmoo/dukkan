'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useTransition } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

import { Button } from './ui/button';

/** Each language is always written in its own script, whatever the current locale (prototype copy). */
const NATIVE_NAMES = new Map<Locale, string>([
  ['ar', 'عربي'],
  ['en', 'English'],
]);

/** `plain`: outlined button; `header`: yellow text on the indigo header; `sidebar`: admin sidebar. */
type Appearance = 'plain' | 'header' | 'sidebar';

const APPEARANCE = new Map<Appearance, string>([
  ['plain', ''],
  [
    'header',
    'min-h-11 border-0 bg-transparent px-3 font-bold text-accent-yellow hover:bg-white/10 focus-visible:ring-offset-indigo',
  ],
  [
    'sidebar',
    'min-h-11 w-full justify-start border border-[#5A4A9A] bg-transparent px-3.5 font-semibold text-white hover:bg-white/10 focus-visible:ring-offset-indigo',
  ],
]);

interface LanguageSwitcherProps {
  appearance?: Appearance;
}

/**
 * Switches to the other locale and stays on the same page (path and query string).
 * The target language's own name is the label, as in the prototype's header and admin sidebar.
 */
export function LanguageSwitcher({ appearance = 'plain' }: LanguageSwitcherProps) {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const target = routing.locales.find((candidate) => candidate !== locale) ?? routing.defaultLocale;
  const query = searchParams.toString();

  return (
    <Button
      variant="secondary"
      className={cn(APPEARANCE.get(appearance))}
      lang={target}
      disabled={pending}
      onClick={() => {
        startTransition(() => {
          router.replace(query ? `${pathname}?${query}` : pathname, { locale: target });
        });
      }}
    >
      {NATIVE_NAMES.get(target)}
    </Button>
  );
}
