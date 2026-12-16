import { routing } from '@/i18n/routing';

const MAX_LENGTH = 512;
const AUTH_PAGES = new Set(['/sign-in', '/sign-up']);

/**
 * Where to go after signing in, from the `?next=` query value. Only a path on this site is
 * accepted, so a crafted link cannot send a freshly signed-in user to another origin
 * (open redirect): it must start with one `/`, and `//host`, backslashes and control characters
 * are refused. A leading locale (`/en/admin`) is dropped, because the locale-aware router adds the
 * current one. Anything else, and the auth pages themselves, fall back to the home page.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || next.length > MAX_LENGTH) return '/';
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (!next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(next)) {
    return '/';
  }
  let path = next;
  for (const locale of routing.locales) {
    if (path === `/${locale}` || path.startsWith(`/${locale}/`) || path.startsWith(`/${locale}?`)) {
      path = path.slice(locale.length + 1) || '/';
      if (path.startsWith('?')) path = `/${path}`;
      break;
    }
  }
  if (path.startsWith('//')) return '/';
  const pathname = path.split(/[?#]/, 1)[0] ?? '/';
  return AUTH_PAGES.has(pathname) ? '/' : path;
}

/** `/sign-in?next=…` for a page path (without locale). */
export function signInHref(next: string): string {
  const target = safeNextPath(next);
  return target === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(target)}`;
}
