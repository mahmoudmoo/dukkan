import { E2E } from '../src/env';
import { expect, test } from '../src/fixtures';

/** Parses a Content-Security-Policy header into its directives. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name !== undefined && name !== '')
      .map(([name = '', ...values]) => [name, values]),
  );
}

// Response headers of the production builds, run once by the `api` project.
test.describe('Security headers', () => {
  test('every web page carries the strict CSP and the hardening headers', async ({ request }) => {
    for (const path of ['/ar', '/en/cart', '/en/sign-in']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const headers = res.headers();
      const policy = directives(headers['content-security-policy'] ?? '');

      expect(policy.get('default-src'), path).toEqual(["'self'"]);
      expect(policy.get('frame-ancestors'), path).toEqual(["'none'"]);
      expect(policy.get('object-src'), path).toEqual(["'none'"]);
      expect(policy.get('base-uri'), path).toEqual(["'self'"]);
      expect(policy.get('form-action'), path).toEqual(["'self'"]);
      // Production builds never allow eval; the only foreign script is Google's sign-in.
      expect(policy.get('script-src'), path).toEqual([
        "'self'",
        "'unsafe-inline'",
        'https://accounts.google.com/gsi/client',
      ]);
      // Images come only from this origin (Blob photos go through Next's optimizer).
      expect(policy.get('img-src'), path).toEqual(["'self'", 'data:', 'blob:']);
      expect(headers['x-frame-options'], path).toBe('DENY');
      expect(headers['x-content-type-options'], path).toBe('nosniff');
      expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
      expect(headers['x-powered-by'], path).toBeUndefined();
    }
  });

  test('the API answers with Helmet headers and no framework banner', async ({ request }) => {
    const res = await request.get(`${E2E.apiUrl}/health`);
    const headers = res.headers();

    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBeDefined();
    expect(headers['x-powered-by']).toBeUndefined();
  });

  test('the daily cron refuses a caller without the secret', async ({ request }) => {
    const res = await request.get(`${E2E.apiUrl}/internal/cron/daily`);
    // 503 when CRON_SECRET is unset (as in this run), 401 when it is set: never 200.
    expect([401, 503]).toContain(res.status());
  });
});
