import { useTranslations } from 'next-intl';

import { ORDER_STATUS_COLORS } from '@/lib/orders/order-status';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@dukkan/shared';

/** The colored status pill of an order (prototype `s-orders-*`). */
export function OrderStatusChip({ status }: Readonly<{ status: OrderStatus }>) {
  const t = useTranslations('orders.status');
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-3.5 py-1 text-[13px] font-extrabold whitespace-nowrap',
        // eslint-disable-next-line security/detect-object-injection -- closed union
        ORDER_STATUS_COLORS[status],
      )}
    >
      {t(status)}
    </span>
  );
}
