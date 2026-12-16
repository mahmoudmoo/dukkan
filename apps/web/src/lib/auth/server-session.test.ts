import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';

import { getServerSession } from './server-session';

let jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      has: (name: string) => jar.has(name),
    }),
}));

const API = 'http://api.test';

beforeEach(() => {
  jar = new Map();
  vi.stubEnv('NEXT_PUBLIC_API_URL', `${API}/`);
  return () => {
    vi.unstubAllEnvs();
  };
});

describe('getServerSession', () => {
  it('is anonymous without any session cookie and asks nobody', async () => {
    await expect(getServerSession()).resolves.toEqual({ kind: 'anonymous' });
  });

  it('is expired when only the session hint is left', async () => {
    jar.set('has_session', '1');
    await expect(getServerSession()).resolves.toEqual({ kind: 'expired' });
  });

  it('forwards only the access cookie and returns the user', async () => {
    jar.set('access_token', 'token-1');
    jar.set('theme', 'dark');
    let cookie: string | null = null;
    server.use(
      http.get(`${API}/me`, ({ request }) => {
        cookie = request.headers.get('cookie');
        return HttpResponse.json(adminUser);
      }),
    );
    await expect(getServerSession()).resolves.toEqual({ kind: 'signed-in', me: adminUser });
    expect(cookie).toBe('access_token=token-1');
  });

  it.each([
    [false, 'anonymous'],
    [true, 'expired'],
  ])('treats a refused access cookie as signed out (hint %s → %s)', async (hint, kind) => {
    jar.set('access_token', 'stale');
    if (hint) jar.set('has_session', '1');
    server.use(http.get(`${API}/me`, () => new HttpResponse(null, { status: 401 })));
    await expect(getServerSession()).resolves.toEqual({ kind });
  });

  it('throws on any other failure instead of guessing', async () => {
    jar.set('access_token', 'token-1');
    server.use(http.get(`${API}/me`, () => new HttpResponse(null, { status: 503 })));
    await expect(getServerSession()).rejects.toThrow('GET /me failed with 503');
  });
});
