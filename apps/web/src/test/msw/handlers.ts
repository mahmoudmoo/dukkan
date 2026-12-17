import { http, HttpResponse } from 'msw';

import type { HealthResponse } from '@dukkan/shared';

export const TEST_API_URL = 'http://api.test';

const SAME_ORIGIN_API = `${globalThis.location.origin}/api`;

export const healthyResponse: HealthResponse = { status: 'ok', version: '0.1.0', uptime: 12 };

/** Default API answers for component tests; a test overrides one with `server.use()`. */
export const handlers = [
  http.get(`${TEST_API_URL}/health`, () => HttpResponse.json(healthyResponse)),
  // Signed out unless a test says otherwise.
  http.get(`${SAME_ORIGIN_API}/me`, () => new HttpResponse(null, { status: 401 })),
  http.post(`${SAME_ORIGIN_API}/auth/refresh`, () => new HttpResponse(null, { status: 401 })),
  // An empty cart unless a test says otherwise.
  http.get(`${SAME_ORIGIN_API}/cart`, () =>
    HttpResponse.json({ items: [], subtotalEgp: 0, itemCount: 0 }),
  ),
];
