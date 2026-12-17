import { NextResponse, type NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';

import { ACCESS_TOKEN_COOKIE, SESSION_HINT_COOKIE } from '@dukkan/shared';

import { routing } from './i18n/routing';
import { signInHref } from './lib/auth/next-path';

const intlMiddleware = createMiddleware(routing);

// eslint-disable-next-line security/detect-non-literal-regexp -- built from our own constants, never from input
const GATED_PATH = new RegExp(
  `^/(${routing.locales.join('|')})(/(?:admin|checkout|orders)(?:/.*)?)$`,
);

/**
 * Locale routing (next-intl) plus the sign-in gate of the admin area, checkout and My orders. Next 16 renamed `middleware.ts`
 * to `proxy.ts` (same matcher and behaviour; it now runs on the Node.js runtime).
 *
 * The gate only checks that a session *cookie exists* and sends visitors without one straight to
 * the sign-in page, so nothing flashes. It cannot verify the token (the API owns the secret), so
 * it is a convenience, not a security boundary: the API rejects unauthenticated and non-admin
 * calls itself, the admin layout re-checks the role from `GET /me` before rendering a page, and the
 * shopper pages re-check the session the same way (`SignedInOnly`).
 */
export default function proxy(request: NextRequest) {
  const match = GATED_PATH.exec(request.nextUrl.pathname);
  if (match) {
    const hasSession =
      request.cookies.has(ACCESS_TOKEN_COOKIE) || request.cookies.has(SESSION_HINT_COOKIE);
    if (!hasSession) {
      const target = signInHref(match[2] ?? '/admin');
      const signIn = request.nextUrl.clone();
      const [pathname, search = ''] = target.split('?');
      signIn.pathname = `/${match[1] ?? routing.defaultLocale}${pathname ?? '/sign-in'}`;
      signIn.search = search ? `?${search}` : '';
      return NextResponse.redirect(signIn);
    }
  }
  return intlMiddleware(request);
}

export const config = {
  // Skip the API proxy, Next internals and any path with a file extension (assets).
  matcher: ['/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
