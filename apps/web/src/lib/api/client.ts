import { ApiErrorSchema, type ApiError } from '@dukkan/shared';

/** One `{ path, message }` entry of an API error's `details` (e.g. the sold-out product ids). */
export type ApiErrorDetail = NonNullable<ApiError['error']['details']>[number];

/** Same-origin prefix that `next.config.ts` rewrites to the API, so session cookies stay first-party. */
export const API_PREFIX = '/api';

/** A non-2xx API answer. Callers branch on `code` (stable), never on the message. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: readonly ApiErrorDetail[] = [],
  ) {
    super(`API request failed with ${status} ${code}`);
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /**
   * A multipart body (a file upload). The browser sets the `multipart/form-data` content type
   * with its boundary, so no content type is set here. Not combined with `body`.
   */
  formData?: FormData;
  /** Extra request headers, e.g. the cart's CSRF header or the checkout's `Idempotency-Key`. */
  headers?: Record<string, string>;
}

async function send(
  path: string,
  { method = 'GET', body, formData, headers = {} }: RequestOptions,
): Promise<Response> {
  const url = new URL(`${API_PREFIX}${path}`, globalThis.location.origin);
  // Same-origin only: the browser attaches the HttpOnly session cookies, scripts never see them.
  if (formData !== undefined) {
    return fetch(url, { method, credentials: 'same-origin', headers, body: formData });
  }
  return fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

let refreshing: Promise<boolean> | null = null;

/**
 * Trades the refresh cookie for new session cookies. One call at a time: several requests that
 * fail with 401 together share a single refresh, because the API rotates the refresh token on
 * use and a second parallel call would look like token reuse and revoke the session.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function toError(response: Response): Promise<ApiRequestError> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return new ApiRequestError(response.status, 'UNKNOWN');
  const { code, details = [] } = parsed.data.error;
  return new ApiRequestError(response.status, code, details);
}

/**
 * Calls the API through the same-origin proxy. On a 401 from a normal endpoint it refreshes the
 * session once and retries; auth endpoints are never retried (a 401 there is the real answer).
 * Resolves with the parsed JSON body, or `undefined` for 204.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options);
  if (response.status === 401 && !path.startsWith('/auth/') && (await refreshSession())) {
    response = await send(path, options);
  }
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
