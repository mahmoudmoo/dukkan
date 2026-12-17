'use client';

import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import { useAdminProduct } from '@/lib/admin/products-api';
import { ApiRequestError } from '@/lib/api/client';

import { ProductForm } from './product-form';

import type { CategoryOption } from './products-view';

/** The edit page's body: loads the product (inactive ones too), then shows the form. */
export function ProductEditor({
  id,
  categories,
}: {
  id: string;
  categories: readonly CategoryOption[];
}) {
  const t = useTranslations('admin.products.form');
  const tCommon = useTranslations('common');
  const product = useAdminProduct(id);

  if (product.isPending) {
    return (
      <div className="flex flex-col gap-4" data-testid="product-loading">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (product.isError) {
    const missing =
      product.error instanceof ApiRequestError &&
      (product.error.status === 404 || product.error.status === 400);
    return missing ? (
      <EmptyState
        title={t('notFound')}
        action={
          <Link href="/admin/products" className="text-primary-hover font-semibold underline">
            {t('back')}
          </Link>
        }
      />
    ) : (
      <ErrorState
        title={t('loadError')}
        retryLabel={tCommon('retry')}
        onRetry={() => {
          void product.refetch();
        }}
      />
    );
  }
  return <ProductForm key={product.data.id} categories={categories} product={product.data} />;
}
