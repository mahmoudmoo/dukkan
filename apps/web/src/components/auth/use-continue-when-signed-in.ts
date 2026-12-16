'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';
import { useMe } from '@/lib/auth/session';

/**
 * Sends the visitor on to `next` as soon as a session exists: right after any way of signing in
 * (each puts the user in the `me` cache), or straight away when they open the page already signed
 * in. `next` was already checked by `safeNextPath`.
 */
export function useContinueWhenSignedIn(next: string) {
  const router = useRouter();
  const me = useMe();
  const signedIn = me.data != null;
  useEffect(() => {
    if (signedIn) router.replace(next);
  }, [signedIn, next, router]);
  return signedIn;
}
