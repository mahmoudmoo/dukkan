import createNextIntlPlugin from 'next-intl/plugin';

import { apiBaseUrl } from './src/lib/api-url';
import { BLOB_HOST_SUFFIX } from './src/lib/catalog/image';

import type { NextConfig } from 'next';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** Where the API lives. Read at build time (set per environment on Vercel). */
const apiUrl = apiBaseUrl();

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Content-Security-Policy. Threat: injected markup
 * loading script from, or sending data to, a foreign origin, and the app being framed.
 * Next.js inlines its bootstrap scripts, so `script-src` still needs 'unsafe-inline' until the app
 * moves to per-request nonces; everything else is locked down:
 * no foreign script hosts, no plugins, no framing, no `<base>` hijack, same-origin forms and XHR.
 * Google Identity Services (the sign-in button) is allowed only at the paths Google documents.
 * Next's dev server needs 'unsafe-eval' for hot reload, so it is added outside production only.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://accounts.google.com/gsi/client`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' https://accounts.google.com/gsi/${isDev ? ' ws:' : ''}`,
  'frame-src https://accounts.google.com/gsi/',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/**
 * Baseline hardening for every page.
 * - Content-Security-Policy: see above.
 * - nosniff: the browser must not guess a type for a response (script-from-upload attacks).
 * - X-Frame-Options: the app is never meant to be framed (clickjacking).
 * - Referrer-Policy: do not leak page paths to third parties.
 * - Permissions-Policy: the app uses no camera, microphone or geolocation.
 */
const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  /**
   * Product photos go through Next's image optimizer, so the browser only ever loads them from
   * this origin (`img-src 'self'` above stays as is). The optimizer fetches seed photos from
   * `public/` and admin uploads from Vercel Blob public stores, and nothing else.
   */
  images: {
    remotePatterns: [{ protocol: 'https', hostname: `*${BLOB_HOST_SUFFIX}` }],
  },
  /**
   * Same-origin API proxy: the browser calls `/api/*` on the web origin and Next forwards it to
   * the API. Web and API are different sites in production (`*.vercel.app` is a public suffix),
   * so without the proxy `SameSite=Lax` session cookies would never be sent. Through the proxy
   * they are first-party cookies.
   */
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${apiUrl}/:path*` }]);
  },
  headers() {
    return Promise.resolve([{ source: '/:path*', headers: SECURITY_HEADERS }]);
  },
};

export default withNextIntl(nextConfig);
