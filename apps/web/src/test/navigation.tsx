import { vi } from 'vitest';

import type { ReactNode } from 'react';

type Href = string | { pathname: string; query?: Record<string, string> };

/** `href` as the real locale-aware Link would print it (without the locale prefix). */
export function hrefToString(href: Href): string {
  if (typeof href === 'string') return href;
  const search = new URLSearchParams(href.query ?? {}).toString();
  return search ? `${href.pathname}?${search}` : href.pathname;
}

export const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };

/**
 * Stand-in for `@/i18n/navigation`:
 * `vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/c/x'))`.
 */
export function navigation(pathname = '/') {
  return {
    usePathname: () => pathname,
    useRouter: () => router,
    Link: ({ href, children, ...rest }: { href: Href; children: ReactNode }) => (
      <a href={hrefToString(href)} {...rest}>
        {children}
      </a>
    ),
  };
}
