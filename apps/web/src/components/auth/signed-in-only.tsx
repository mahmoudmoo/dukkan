'use client';

import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';

import { ErrorState } from '@/components/ui/error-state';
import { usePathname, useRouter } from '@/i18n/navigation';
import { signInHref } from '@/lib/auth/next-path';
import { useMe } from '@/lib/auth/session';

/**
 * Shows its children to a signed-in shopper only; anyone else goes to sign-in and comes back
 * (`next`). `proxy.ts` already sends visitors without a session cookie there before the page
 * loads; this covers a session that ended since. The API checks the session on every call anyway:
 * this only decides what renders.
 */
export function SignedInOnly({ children }: Readonly<{ children: ReactNode }>) {
  const t = useTranslations('auth.guard');
  const common = useTranslations('common');
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const signedOut = me.isSuccess && me.data === null;

  useEffect(() => {
    if (signedOut) router.replace(signInHref(pathname));
  }, [signedOut, router, pathname]);

  if (me.isError) {
    return (
      <ErrorState
        title={t('error')}
        retryLabel={common('retry')}
        onRetry={() => {
          void me.refetch();
        }}
      />
    );
  }
  if (me.isPending || signedOut) {
    return (
      <p role="status" className="text-muted-foreground py-10 text-center">
        {t('checking')}
      </p>
    );
  }
  return children;
}
