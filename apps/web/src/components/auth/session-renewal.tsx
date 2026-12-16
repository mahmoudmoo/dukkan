'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { refreshSession } from '@/lib/api/client';
import { signInHref } from '@/lib/auth/next-path';

/**
 * Shown by a guarded server layout when the access cookie has expired but a refresh cookie exists
 * (the server cannot use it: it is scoped to `/api/auth`). Trades it for new cookies through the
 * same-origin proxy and renders the page again; if the session is over, goes to sign-in and back.
 * `refreshSession` is shared, so React's double effect in development still refreshes only once
 * (a second parallel refresh would look like token reuse and end the session).
 */
export function SessionRenewal() {
  const t = useTranslations('auth');
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    void refreshSession().then((renewed) => {
      if (cancelled) return;
      if (renewed) router.refresh();
      else router.replace(signInHref(pathname));
    });
    return () => {
      cancelled = true;
    };
  }, [router, pathname]);

  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <p role="status" className="text-muted-foreground">
        {t('renewing')}
      </p>
      <Link href={signInHref(pathname)} className="text-primary font-semibold underline">
        {t('signIn.submit')}
      </Link>
    </main>
  );
}
