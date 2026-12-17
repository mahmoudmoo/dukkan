'use server';

import { updateTag } from 'next/cache';

import { getServerSession } from '@/lib/auth/server-session';

import { CATALOG_CACHE_TAG } from './cache-tag';

/**
 * Drops the storefront's cached catalog reads after an admin changed a product, so the store
 * shows the change on the next visit instead of up to a minute later. Only a signed-in admin can
 * trigger it; for anyone else (or when the session cannot be read) it does nothing, and the
 * cache simply expires on its own.
 */
export async function refreshStoreCatalog(): Promise<boolean> {
  if (!(await isAdmin())) return false;
  updateTag(CATALOG_CACHE_TAG);
  return true;
}

async function isAdmin(): Promise<boolean> {
  try {
    const session = await getServerSession();
    return session.kind === 'signed-in' && session.me.role === 'ADMIN';
  } catch {
    return false;
  }
}
