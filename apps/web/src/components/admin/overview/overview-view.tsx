'use client';

import { useLocale, useTranslations } from 'next-intl';

import { OrderStatusChip } from '@/components/orders/order-status-chip';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { Link } from '@/i18n/navigation';
import { type Locale } from '@/i18n/routing';
import { useAdminOverview } from '@/lib/admin/orders-api';
import { formatNumber, formatPrice } from '@/lib/format';
import { ADMIN_LOW_STOCK_THRESHOLD, type AdminOverview } from '@dukkan/shared';

interface Kpi {
  id: string;
  label: string;
  value: string;
  note: string;
}

/** A KPI card as in the prototype: muted label, big dark-purple number, muted note. */
function KpiCard({ kpi }: { kpi: Kpi }) {
  return (
    <li
      data-testid={`kpi-${kpi.id}`}
      className="flex flex-col gap-1.5 rounded-[14px] border border-[#E4DEF5] bg-white p-[18px]"
    >
      <span className="text-[13px] text-[#5B4F7A]">{kpi.label}</span>
      <span className="font-display text-[30px] leading-tight font-black text-[#24125F]">
        {kpi.value}
      </span>
      <span className="text-xs text-[#5B4F7A]">{kpi.note}</span>
    </li>
  );
}

function useKpis(overview: AdminOverview): Kpi[] {
  const t = useTranslations('admin.overview');
  const locale = useLocale() as Locale;
  return [
    {
      id: 'sales',
      label: t('salesToday'),
      value: formatPrice(overview.salesTodayEgp, locale),
      note: t('salesTodayNote'),
    },
    {
      id: 'orders',
      label: t('ordersToday'),
      value: formatNumber(overview.ordersToday),
      note: t('ordersTodayNote', { count: overview.ordersNew }),
    },
    {
      id: 'low-stock',
      label: t('lowStock'),
      value: formatNumber(overview.productsLowStock),
      note: t('lowStockNote', { threshold: formatNumber(ADMIN_LOW_STOCK_THRESHOLD) }),
    },
    {
      id: 'assistant',
      label: t('assistantMessages'),
      value: formatNumber(overview.assistantMessagesToday),
      note: t('assistantMessagesNote'),
    },
    {
      id: 'searches',
      label: t('searchesToday'),
      value: formatNumber(overview.searchesToday),
      note: t('searchesTodayNote'),
    },
  ];
}

function OverviewContent({ overview }: { overview: AdminOverview }) {
  const t = useTranslations('admin.overview');
  const tOrders = useTranslations('admin.orders');
  const locale = useLocale() as Locale;
  const kpis = useKpis(overview);

  return (
    <>
      <ul
        aria-label={t('kpisLabel')}
        className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5"
      >
        {kpis.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[19px] font-bold">{t('recentOrders')}</h2>
        <Link
          href="/admin/orders"
          className="text-primary-hover focus-visible:ring-ring rounded-sm py-2 font-bold hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {t('seeAll')}
        </Link>
      </div>
      {overview.recentOrders.length === 0 ? (
        <p className="rounded-[14px] border border-[#E4DEF5] bg-white p-6 text-center text-[#5B4F7A]">
          {t('noOrders')}
        </p>
      ) : (
        <Table label={t('recentOrders')} className="min-w-[560px] bg-white">
          <thead>
            <tr>
              <TableHeaderCell className="w-1/5">{tOrders('columns.number')}</TableHeaderCell>
              <TableHeaderCell className="w-[30%]">{tOrders('columns.customer')}</TableHeaderCell>
              <TableHeaderCell className="w-1/4">{tOrders('columns.total')}</TableHeaderCell>
              <TableHeaderCell className="w-1/4">{tOrders('columns.status')}</TableHeaderCell>
            </tr>
          </thead>
          <tbody>
            {overview.recentOrders.map((order) => (
              <tr key={order.id} data-testid="recent-order-row" data-number={order.number}>
                <th scope="row" className="border-border border-t px-4 py-3 text-start">
                  <Link
                    href={`/admin/orders?open=${encodeURIComponent(order.id)}`}
                    aria-label={t('openOrder', { number: order.number })}
                    className="text-primary-hover focus-visible:ring-ring rounded-sm font-bold hover:underline focus-visible:ring-2 focus-visible:outline-none"
                  >
                    <span dir="ltr">{order.number}</span>
                  </Link>
                </th>
                <TableCell>{order.fullName}</TableCell>
                <TableCell className="font-semibold whitespace-nowrap">
                  {formatPrice(order.totalEgp, locale)}
                </TableCell>
                <TableCell>
                  <OrderStatusChip status={order.status} />
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

/**
 * Admin overview (prototype `a-overview`): today's numbers in Cairo time as KPI cards, and the
 * five newest orders, each linking to its open row on the orders page.
 */
export function OverviewView() {
  const t = useTranslations('admin.overview');
  const tCommon = useTranslations('common');
  const overview = useAdminOverview();

  return (
    <div className="flex flex-col gap-[22px]">
      <h1 className="font-display text-[26px] font-bold">{t('title')}</h1>
      {overview.isPending ? (
        <div className="flex flex-col gap-3.5" data-testid="overview-loading">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-[118px] rounded-[14px]" />
            ))}
          </div>
          <Skeleton className="h-48 rounded-[14px]" />
        </div>
      ) : overview.isError ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={tCommon('retry')}
          onRetry={() => {
            void overview.refetch();
          }}
        />
      ) : (
        <OverviewContent overview={overview.data} />
      )}
    </div>
  );
}
