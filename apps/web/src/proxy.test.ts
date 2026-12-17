import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import proxy, { config } from './proxy';

function run(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(new URL(path, 'http://localhost:3000'), { headers }));
}

const location = (response: Response) => response.headers.get('location');

describe('proxy', () => {
  // eslint-disable-next-line security/detect-non-literal-regexp -- the pattern is our own constant
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it.each(['/', '/en', '/ar/anything'])('runs for page route %s', (path) => {
    expect(matcher.test(path)).toBe(true);
  });

  it.each(['/api/health', '/_next/static/chunk.js', '/favicon.ico', '/robots.txt'])(
    'skips %s',
    (path) => {
      expect(matcher.test(path)).toBe(false);
    },
  );

  it('sends a visitor without a preference to the default locale (ar)', () => {
    expect(location(run('/'))).toBe('http://localhost:3000/ar');
  });

  it('honours Accept-Language on the first visit', () => {
    expect(location(run('/', { 'accept-language': 'en-US,en;q=0.9' }))).toBe(
      'http://localhost:3000/en',
    );
  });

  it('lets a localized path through', () => {
    const response = run('/en');
    expect(location(response)).toBeNull();
    expect(response.status).toBe(200);
  });
});

describe('proxy sign-in gate', () => {
  it.each([
    '/admin',
    '/admin/products',
    '/admin/orders',
    '/checkout',
    '/orders',
    '/orders/abc/placed',
  ])('sends a signed-out visitor of /en%s to the sign-in page, remembering the target', (path) => {
    expect(location(run(`/en${path}`))).toBe(
      `http://localhost:3000/en/sign-in?next=${encodeURIComponent(path)}`,
    );
  });

  it('keeps the visitor language in the redirect', () => {
    expect(location(run('/ar/admin'))).toBe('http://localhost:3000/ar/sign-in?next=%2Fadmin');
  });

  it.each(['access_token=a', 'has_session=1'])('lets a visitor with the cookie %s in', (cookie) => {
    for (const path of ['/en/admin', '/en/checkout', '/en/orders']) {
      const response = run(path, { cookie });
      expect(location(response)).toBeNull();
      expect(response.status).toBe(200);
    }
  });

  it('does not gate the store, the sign-in page or look-alike paths', () => {
    expect(location(run('/en'))).toBeNull();
    expect(location(run('/en/sign-in'))).toBeNull();
    expect(location(run('/en/administrator'))).toBeNull();
    expect(location(run('/en/cart'))).toBeNull();
    expect(location(run('/en/ordersx'))).toBeNull();
  });
});
