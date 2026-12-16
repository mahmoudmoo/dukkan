'use client';

import { useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { ErrorState } from '@/components/ui/error-state';
import { useRouter } from '@/i18n/navigation';

/**
 * "We could not load the products" with a retry. Without `onRetry` the retry re-renders the
 * page on the server (`router.refresh()`), which fetches the catalog again.
 */
export function CatalogError({ onRetry }: Readonly<{ onRetry?: () => void }>) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <ErrorState
      title={t('catalog.errorTitle')}
      description={t('catalog.errorHint')}
      retryLabel={t('common.retry')}
      onRetry={
        onRetry ??
        (() => {
          router.refresh();
        })
      }
    />
  );
}

/**
 * For a route's `error.tsx`: re-fetches the server data (`router.refresh()`) and then resets the
 * boundary, so "Try again" really asks the API again instead of re-rendering the old error.
 */
export function CatalogSegmentError({ reset }: Readonly<{ reset: () => void }>) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  return (
    <CatalogError
      onRetry={() => {
        startTransition(() => {
          router.refresh();
          reset();
        });
      }}
    />
  );
}
