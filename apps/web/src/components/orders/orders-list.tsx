'use client';

import { ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { ProductImage } from '@/components/catalog/product-image';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatDate, formatPrice } from '@/lib/format';
import { useOrder, useOrders } from '@/lib/orders/use-orders';
import { cn } from '@/lib/utils';
import type { OrderSummary } from '@dukkan/shared';

import { OrderStatusChip } from './order-status-chip';

/** The order's lines as they were bought (snapshot name, photo and price), loaded when opened. */
function OrderLines({ orderId }: Readonly<{ orderId: string }>) {
  const t = useTranslations('orders');
  const locale = useLocale() as Locale;
  const order = useOrder(orderId);

  if (order.isPending) {
    return (
      <p role="status" className="text-sm text-[#5b4f7a]">
        {t('linesLoading')}
      </p>
    );
  }
  if (order.isError) {
    return (
      <p role="alert" className="text-sm font-bold text-[#9b1c13]">
        {t('linesError')}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2.5">
      {order.data.items.map((line) => (
        <li key={line.productId} className="flex items-center gap-3">
          <div className="relative size-14 flex-none overflow-hidden rounded-xl bg-[#f3f0fa]">
            <ProductImage src={line.imageUrl} alt="" fill sizes="56px" className="object-cover" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-bold">{locale === 'ar' ? line.nameAr : line.nameEn}</span>
            <span className="text-[13px] text-[#5b4f7a]">
              {t('unitPrice', { price: formatPrice(line.unitPriceEgp, locale) })} ·{' '}
              {t('lineQuantity', { quantity: line.quantity })}
            </span>
          </div>
          <span className="font-bold whitespace-nowrap">
            {formatPrice(line.lineTotalEgp, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OrderRow({ order }: Readonly<{ order: OrderSummary }>) {
  const t = useTranslations('orders');
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const panelId = `order-lines-${order.id}`;

  return (
    <li className="flex flex-col gap-3 rounded-[20px] border-2 border-[#eee8ff] bg-white px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="font-display text-[17px] font-black" dir="ltr">
          {order.number}
        </span>
        <span className="text-sm text-[#5b4f7a]">
          {t('placedOn', { date: formatDate(order.createdAt) })}
        </span>
        <span className="text-sm">{t('items', { count: order.itemCount })}</span>
        <span className="font-extrabold">{formatPrice(order.totalEgp, locale)}</span>
        <span className="ms-auto flex items-center gap-2">
          <OrderStatusChip status={order.status} />
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={t(open ? 'hideItems' : 'showItems', { number: order.number })}
            onClick={() => {
              setOpen((value) => !value);
            }}
            className="focus-visible:ring-ring grid size-11 place-items-center rounded-full hover:bg-[#f3f0fa] focus-visible:ring-2 focus-visible:outline-none"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn('size-5 transition-transform', open && 'rotate-180')}
            />
          </button>
        </span>
      </div>
      <div id={panelId} hidden={!open}>
        {open ? <OrderLines orderId={order.id} /> : null}
      </div>
    </li>
  );
}

/** "My orders" (prototype `s-orders-*`): newest first, ten to a page, each row expandable. */
export function OrdersList() {
  const t = useTranslations('orders');
  const common = useTranslations('common');
  const [page, setPage] = useState(1);
  const orders = useOrders(page);

  if (orders.isPending) {
    return (
      <div role="status" aria-label={t('loading')} className="flex flex-col gap-3">
        <Skeleton className="h-[76px] rounded-[20px]" />
        <Skeleton className="h-[76px] rounded-[20px]" />
        <Skeleton className="h-[76px] rounded-[20px]" />
      </div>
    );
  }
  if (orders.isError) {
    return (
      <ErrorState
        title={t('loadError')}
        retryLabel={common('retry')}
        onRetry={() => {
          void orders.refetch();
        }}
      />
    );
  }
  if (orders.data.items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[22px] bg-[#eee8ff] p-11 text-center">
        <p className="font-semibold">{t('empty')}</p>
        <Link
          href="/search"
          className="bg-primary focus-visible:ring-ring inline-flex min-h-[46px] items-center rounded-xl px-5 py-2.5 font-extrabold text-white focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {t('startShopping')}
        </Link>
      </div>
    );
  }

  const { totalPages } = orders.data;
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label={t('list')} className="flex flex-col gap-3">
        {orders.data.items.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </ul>
      {totalPages > 1 ? (
        <nav
          aria-label={t('pageOf', { page, pages: totalPages })}
          className="flex items-center justify-center gap-3"
        >
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => {
              setPage((value) => value - 1);
            }}
          >
            {t('previous')}
          </Button>
          <span className="text-sm text-[#5b4f7a]">{t('pageOf', { page, pages: totalPages })}</span>
          <Button
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => {
              setPage((value) => value + 1);
            }}
          >
            {t('next')}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
