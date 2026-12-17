'use client';

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useState } from 'react';

import { OrderStatusChip } from '@/components/orders/order-status-chip';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { type Locale } from '@/i18n/routing';
import { type OrderFilter, useAdminOrders, useMoveOrder } from '@/lib/admin/orders-api';
import { ApiRequestError } from '@/lib/api/client';
import { formatDate, formatNumber, formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ORDER_STATUSES, type AdminOrderSummary, type OrderStatus } from '@dukkan/shared';

import { canCancel, nextStepOf } from './order-actions';
import { OrderDetails } from './order-details';

const COLUMN_COUNT = 7;

/** The prototype's status pills: dark purple when on, white with a lilac border when off. */
function StatusFilter({
  value,
  onChange,
}: {
  value: OrderFilter;
  onChange: (filter: OrderFilter) => void;
}) {
  const t = useTranslations('admin.orders');
  const tStatus = useTranslations('orders.status');
  const options: { value: OrderFilter; label: string }[] = [
    { value: 'ALL', label: t('all') },
    ...ORDER_STATUSES.map((status) => ({ value: status, label: tStatus(status) })),
  ];
  return (
    <div role="group" aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onChange(option.value);
            }}
            className={cn(
              'focus-visible:ring-ring min-h-10 rounded-full border px-4 py-2 font-semibold focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
              on
                ? 'border-[#24125F] bg-[#24125F] text-white'
                : 'border-[#E4DEF5] bg-white text-[#24125F] hover:bg-[#F6F3FD]',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="flex flex-col gap-2" data-testid="orders-loading">
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
}

/**
 * Admin orders (prototype `a-orders`): status pills, one row per order with its action ("Mark
 * shipped" for a new order, "Mark delivered" for a shipped one), 20 a page. A row opens to show
 * its lines and shipping address, and a new order can be cancelled from there after a
 * confirmation. Moves show at once and are rolled back if the API refuses them.
 */
export function OrdersView({ initialOpenId }: { initialOpenId?: string }) {
  const t = useTranslations('admin.orders');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const [filter, setFilter] = useState<OrderFilter>('ALL');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(initialOpenId === undefined ? [] : [initialOpenId]),
  );
  const [cancelling, setCancelling] = useState<AdminOrderSummary | null>(null);
  const orders = useAdminOrders(filter, page);
  const move = useMoveOrder();

  const toggle = (id: string) => {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const moveOrder = (order: AdminOrderSummary, to: OrderStatus, done: string) => {
    move.mutate(
      { id: order.id, status: to },
      {
        onSuccess: () => {
          toast.show(done);
        },
        onError: (error) => {
          const conflict = error instanceof ApiRequestError && error.status === 409;
          toast.show(
            t(conflict ? 'moveConflict' : 'moveFailed', { number: order.number }),
            'error',
          );
        },
        onSettled: () => {
          setCancelling(null);
        },
      },
    );
  };

  const moving = move.isPending ? move.variables : undefined;
  const isMoving = (id: string) => moving?.id === id;
  const data = orders.data;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-[26px] font-bold">{t('title')}</h1>
      <StatusFilter
        value={filter}
        onChange={(next) => {
          setFilter(next);
          setPage(1);
        }}
      />

      {orders.isPending ? (
        <LoadingRows />
      ) : orders.isError || data === undefined ? (
        <ErrorState
          title={t('loadError')}
          retryLabel={tCommon('retry')}
          onRetry={() => {
            void orders.refetch();
          }}
        />
      ) : data.items.length === 0 ? (
        <EmptyState title={filter === 'ALL' ? t('empty') : t('emptyFiltered')} />
      ) : (
        <>
          <Table label={t('tableLabel')} className="min-w-[820px] bg-white">
            <thead>
              <tr>
                <TableHeaderCell>{t('columns.number')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.customer')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.date')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.items')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.total')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.status')}</TableHeaderCell>
                <TableHeaderCell>{t('columns.action')}</TableHeaderCell>
              </tr>
            </thead>
            <tbody>
              {data.items.map((order) => {
                const expanded = open.has(order.id);
                const panelId = `admin-order-${order.id}`;
                const step = nextStepOf(order.status);
                return (
                  <Fragment key={order.id}>
                    <tr data-testid="admin-order-row" data-number={order.number}>
                      <th scope="row" className="border-border border-t px-4 py-3 text-start">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={panelId}
                          aria-label={t(expanded ? 'hideDetails' : 'showDetails', {
                            number: order.number,
                          })}
                          onClick={() => {
                            toggle(order.id);
                          }}
                          className="focus-visible:ring-ring -ms-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-bold hover:bg-[#F6F3FD] focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <ChevronDown
                            aria-hidden="true"
                            className={cn('size-4 transition-transform', expanded && 'rotate-180')}
                          />
                          <span dir="ltr">{order.number}</span>
                        </button>
                      </th>
                      <TableCell>{order.fullName}</TableCell>
                      <TableCell className="whitespace-nowrap text-[#5B4F7A]">
                        {formatDate(order.createdAt)}
                      </TableCell>
                      <TableCell>{formatNumber(order.itemCount)}</TableCell>
                      <TableCell className="font-semibold whitespace-nowrap">
                        {formatPrice(order.totalEgp, locale)}
                      </TableCell>
                      <TableCell>
                        <OrderStatusChip status={order.status} />
                      </TableCell>
                      <TableCell>
                        {step === null ? null : (
                          <Button
                            variant="secondary"
                            aria-label={t(step.ariaLabel, { number: order.number })}
                            loading={isMoving(order.id) && moving?.status === step.to}
                            disabled={isMoving(order.id)}
                            className="min-h-[38px] rounded-[9px] border-[#E4DEF5] bg-white px-3 font-semibold whitespace-nowrap"
                            onClick={() => {
                              moveOrder(order, step.to, t(step.done, { number: order.number }));
                            }}
                          >
                            {t(step.label)}
                          </Button>
                        )}
                      </TableCell>
                    </tr>
                    <tr id={panelId} hidden={!expanded} data-testid="admin-order-details">
                      <td colSpan={COLUMN_COUNT} className="bg-[#FBFAFF] px-4 py-4">
                        {expanded ? (
                          <OrderDetails
                            orderId={order.id}
                            actions={
                              canCancel(order.status) ? (
                                <Button
                                  variant="ghost"
                                  className="text-danger mt-2 self-start px-0 font-semibold hover:bg-transparent hover:underline"
                                  disabled={isMoving(order.id)}
                                  onClick={() => {
                                    setCancelling(order);
                                  }}
                                >
                                  {t('cancelOrder')}
                                </Button>
                              ) : null
                            }
                          />
                        ) : null}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </Table>
          {data.totalPages > 1 ? (
            <nav aria-label={t('pagination')} className="flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => {
                  setPage((current) => current - 1);
                }}
              >
                <DirectionalIcon icon={ChevronLeft} />
                {t('previous')}
              </Button>
              <span className="text-muted-foreground text-sm" aria-live="polite">
                {t('pageOf', { page: data.page, total: data.totalPages })}
              </span>
              <Button
                variant="secondary"
                disabled={page >= data.totalPages}
                onClick={() => {
                  setPage((current) => current + 1);
                }}
              >
                {t('next')}
                <DirectionalIcon icon={ChevronRight} />
              </Button>
            </nav>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(next) => {
          if (!next) setCancelling(null);
        }}
        title={t('cancelTitle', { number: cancelling?.number ?? '' })}
        description={t('cancelBody', { count: cancelling?.itemCount ?? 0 })}
        confirmLabel={t('cancelConfirm')}
        cancelLabel={t('cancelKeep')}
        destructive
        loading={cancelling !== null && isMoving(cancelling.id)}
        onConfirm={() => {
          if (cancelling) {
            moveOrder(cancelling, 'CANCELLED', t('cancelled', { number: cancelling.number }));
          }
        }}
      />
    </div>
  );
}
