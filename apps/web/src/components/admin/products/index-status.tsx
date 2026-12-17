'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { EmbeddingStatus } from '@dukkan/shared';

const LOOK = new Map<
  EmbeddingStatus,
  { key: 'indexed' | 'indexing' | 'failed'; className: string }
>([
  ['INDEXED', { key: 'indexed', className: 'bg-[#DDF7F0] text-[#0B6B53]' }],
  ['PENDING', { key: 'indexing', className: 'bg-[#FFF0C2] text-[#6B4A00]' }],
  ['FAILED', { key: 'failed', className: 'bg-red-50 text-danger' }],
]);

interface IndexStatusProps {
  status: EmbeddingStatus;
  productName: string;
  /** Asks the API to embed the failed product again; only offered for FAILED. */
  onRetry: () => void;
  /** A retry was just sent (reindexing is limited to once a minute). */
  retrying: boolean;
}

/**
 * The search-index chip of a product row: mint "Indexed", yellow "Indexing…" (just saved, being
 * embedded), red "Failed" with a retry button. The chip's words carry the state, not only its color.
 */
export function IndexStatus({ status, productName, onRetry, retrying }: IndexStatusProps) {
  const t = useTranslations('admin.products');
  const look = LOOK.get(status) ?? { key: 'indexing', className: '' };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        data-testid="index-status"
        data-status={status}
        className={cn(
          'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
          look.className,
        )}
      >
        {t(`status.${look.key}`)}
      </span>
      {status === 'FAILED' ? (
        <Button
          variant="secondary"
          className="min-h-9 px-3 py-1 text-xs"
          disabled={retrying}
          aria-label={retrying ? undefined : t('retryLabel', { name: productName })}
          onClick={onRetry}
        >
          {retrying ? t('retrying') : t('retry')}
        </Button>
      ) : null}
    </div>
  );
}
