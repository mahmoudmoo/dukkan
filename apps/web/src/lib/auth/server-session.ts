import { cookies } from 'next/headers';

import { apiBaseUrl } from '@/lib/api-url';
import { ACCESS_TOKEN_COOKIE, MeSchema, SESSION_HINT_COOKIE, type Me } from '@dukkan/shared';

/**
 * - `signed-in`: the API accepted the access cookie and said who it belongs to.
 * - `expired`: no valid access cookie, but the `has_session` hint says a refresh cookie exists;
 *   only the browser can trade it (the refresh cookie is scoped to `/api/auth`).
 * - `anonymous`: nobody is signed in.
 */
export type ServerSession =
  { kind: 'signed-in'; me: Me } | { kind: 'expired' } | { kind: 'anonymous' };

/**
 * Asks the API who the request's access cookie belongs to (`GET /me`), from a server component.
 * Only the access cookie is forwarded, never the rest of the browser's cookies. The API stays the
 * only judge of the token; a network or 5xx failure throws, so the page shows its error state
 * instead of treating the visitor as signed out.
 */
export async function getServerSession(): Promise<ServerSession> {
  const jar = await cookies();
  const access = jar.get(ACCESS_TOKEN_COOKIE)?.value;
  const signedOut: ServerSession = jar.has(SESSION_HINT_COOKIE)
    ? { kind: 'expired' }
    : { kind: 'anonymous' };
  if (!access) return signedOut;

  const response = await fetch(`${apiBaseUrl()}/me`, {
    headers: { accept: 'application/json', cookie: `${ACCESS_TOKEN_COOKIE}=${access}` },
    cache: 'no-store',
  });
  if (response.status === 401) return signedOut;
  if (!response.ok) throw new Error(`GET /me failed with ${String(response.status)}`);
  return { kind: 'signed-in', me: MeSchema.parse(await response.json()) };
}
