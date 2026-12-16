import { createCorsOriginCheck, isValidCorsOrigin } from './cors-origins';

const PREVIEW_PATTERN = 'https://dukkan-web-*-mahmoud-ashraf2.vercel.app';

describe('isValidCorsOrigin', () => {
  it.each([
    'http://localhost:3000',
    'https://dukkan-web.vercel.app',
    PREVIEW_PATTERN,
    'https://*-preview.example.com',
  ])('accepts %s', (origin) => {
    expect(isValidCorsOrigin(origin)).toBe(true);
  });

  it.each([
    ['not a URL', 'not-a-url'],
    ['no scheme', 'dukkan-web.vercel.app'],
    ['another scheme', 'ftp://dukkan-web.vercel.app'],
    ['a path', 'https://dukkan-web.vercel.app/'],
    ['credentials', 'https://user@dukkan-web.vercel.app'],
    ['an upper-case host', 'https://Dukkan-web.vercel.app'],
    ['an underscore', 'https://dukkan_web.vercel.app'],
    ['any subdomain', 'https://*.vercel.app'],
    ['a bare wildcard label', 'https://*-.example.com'],
    ['a wildcard outside the first label', 'https://dukkan.*.example.com'],
    ['a wildcard on a two-label host', 'https://dukkan-*.app'],
    ['two wildcards', 'https://*-web-*.example.com'],
    ['a wildcard in the port', 'https://dukkan.example.com:*'],
  ])('rejects %s', (_case, origin) => {
    expect(isValidCorsOrigin(origin)).toBe(false);
  });
});

describe('createCorsOriginCheck', () => {
  const isAllowed = createCorsOriginCheck(['https://dukkan-web.vercel.app', PREVIEW_PATTERN]);

  it('allows exact origins', () => {
    expect(isAllowed('https://dukkan-web.vercel.app')).toBe(true);
  });

  it('lets requests without an Origin header through (not a CORS request)', () => {
    expect(isAllowed(undefined)).toBe(true);
  });

  it.each([
    'https://dukkan-web-git-doc-4-mahmoud-ashraf2.vercel.app',
    'https://dukkan-web-a1b2c3d4e-mahmoud-ashraf2.vercel.app',
  ])('allows the preview origin %s', (origin) => {
    expect(isAllowed(origin)).toBe(true);
  });

  it.each([
    'https://evil.example',
    'http://dukkan-web.vercel.app',
    'https://dukkan-web-x-mahmoud-ashraf2.vercel.app.evil.example',
    'https://evil.dukkan-web-x-mahmoud-ashraf2.vercel.app',
    'https://dukkan-web-a.b-mahmoud-ashraf2.vercel.app',
    'https://dukkan-web--mahmoud-ashraf2.vercel.app',
    'https://dukkan-web-mahmoud-ashraf2.vercel.app',
  ])('rejects %s', (origin) => {
    expect(isAllowed(origin)).toBe(false);
  });
});
