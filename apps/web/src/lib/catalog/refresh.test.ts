import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerSession, type ServerSession } from '@/lib/auth/server-session';

import { CATALOG_CACHE_TAG } from './cache-tag';
import { refreshStoreCatalog } from './refresh';

const updateTag = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ updateTag }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn() }));

const sessionOf = (session: ServerSession) => {
  vi.mocked(getServerSession).mockResolvedValue(session);
};
const me = (role: 'ADMIN' | 'CUSTOMER') => ({
  id: 'u1',
  email: 'someone@example.com',
  name: 'Someone',
  role,
});

beforeEach(() => {
  updateTag.mockClear();
});

describe('refreshStoreCatalog', () => {
  it('drops the cached catalog for a signed-in admin', async () => {
    sessionOf({ kind: 'signed-in', me: me('ADMIN') });
    await expect(refreshStoreCatalog()).resolves.toBe(true);
    expect(updateTag).toHaveBeenCalledWith(CATALOG_CACHE_TAG);
  });

  it.each<ServerSession>([
    { kind: 'signed-in', me: me('CUSTOMER') },
    { kind: 'expired' },
    { kind: 'anonymous' },
  ])('does nothing for a $kind visitor who is not an admin', async (session) => {
    sessionOf(session);
    await expect(refreshStoreCatalog()).resolves.toBe(false);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('does nothing when the session cannot be read', async () => {
    vi.mocked(getServerSession).mockRejectedValue(new Error('API down'));
    await expect(refreshStoreCatalog()).resolves.toBe(false);
    expect(updateTag).not.toHaveBeenCalled();
  });
});
