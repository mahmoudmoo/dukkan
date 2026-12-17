'use client';

import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { ApiRequestError } from '@/lib/api/client';
import { formatPrice } from '@/lib/format';
import { useOrder } from '@/lib/orders/use-orders';

const actionClasses =
  'inline-flex min-h-[48px] items-center justify-center rounded-[14px] px-5 py-2.5 font-extrabold focus-visible:ring-2 focus-visible:ring-accent-yellow focus-visible:ring-offset-2 focus-visible:ring-offset-indigo focus-visible:outline-none';

/** "Order placed" (prototype `s-done-*`): tick, order number, total and where to go next. */
export function OrderPlaced({ orderId }: Readonly<{ orderId: string }>) {
  const t = useTranslations('orders.placed');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const order = useOrder(orderId);

  if (order.isPending) {
    return (
      <div role="status" aria-label={t('title')} className="mx-auto w-full max-w-[560px]">
        <Skeleton className="h-[380px] rounded-[28px]" />
      </div>
    );
  }
  if (order.isError) {
    const missing = order.error instanceof ApiRequestError && order.error.status === 404;
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-3">
        <ErrorState
          title={t('notFound')}
          {...(missing
            ? {}
            : {
                retryLabel: common('retry'),
                onRetry: () => {
                  void order.refetch();
                },
              })}
        />
        <Link href="/orders" className="text-center font-bold underline underline-offset-2">
          {t('track')}
        </Link>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="order-placed-title"
      className="bg-indigo mx-auto flex w-full max-w-[560px] flex-col items-center gap-4 rounded-[28px] px-6 py-11 text-center text-white sm:px-11"
    >
      <div
        aria-hidden="true"
        className="bg-accent-yellow text-indigo grid size-[76px] -rotate-6 place-items-center rounded-[22px]"
      >
        <Check className="size-10" strokeWidth={3.5} />
      </div>
      <h1 id="order-placed-title" className="font-display text-[34px] font-black">
        {t('title')}
      </h1>
      <dl className="flex flex-col items-center gap-1">
        <div className="flex flex-wrap justify-center gap-2">
          <dt className="text-[#cfc6f2]">{t('number')}</dt>
          <dd className="text-accent-yellow font-extrabold" dir="ltr">
            {order.data.number}
          </dd>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <dt className="text-[#cfc6f2]">{t('total')}</dt>
          <dd className="font-extrabold">{formatPrice(order.data.totalEgp, locale)}</dd>
        </div>
      </dl>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        <Link href="/orders" className={`bg-primary text-white ${actionClasses}`}>
          {t('track')}
        </Link>
        <Link href="/" className={`border-2 border-white/60 text-white ${actionClasses}`}>
          {t('keepShopping')}
        </Link>
      </div>
    </section>
  );
}
