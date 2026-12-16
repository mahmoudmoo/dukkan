import { http, HttpResponse } from 'msw';

import type { HealthResponse } from '@dukkan/shared';

export const TEST_API_URL = 'http://api.test';

export const healthyResponse: HealthResponse = { status: 'ok', version: '0.1.0', uptime: 12 };

/** Default API answers for component tests; a test overrides one with `server.use()`. */
export const handlers = [
  http.get(`${TEST_API_URL}/health`, () => HttpResponse.json(healthyResponse)),
];
