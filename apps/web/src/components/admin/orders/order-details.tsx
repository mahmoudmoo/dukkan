'use client';

import { useLocale, useTranslations } from 'next-intl';

import { ProductImage } from '@/components/catalog/product-image';
import { type Locale } from '@/i18n/routing';
import { useAdminOrder } from '@/lib/admin/orders-api';
import { formatPrice } from '@/lib/format';

import type { ReactNode } from 'react';

/**
 * An order's expanded row: its lines as they were bought and where it ships. Loaded when the row
 * opens, since the list itself never carries the phone or street address. `actions` (the cancel
 * button) sits under the address.
 */
export function OrderDetails({ orderId, actions }: { orderId: string; actions?: ReactNode }) {
  const t = useTranslations('admin.orders');
  const locale = useLocale() as Locale;
  const order = useAdminOrder(orderId);

  if (order.isPending) {
    return (
      <p role="status" className="text-sm text-[#5B4F7A]">
        {t('detailsLoading')}
      </p>
    );
  }
  if (order.isError) {
    return (
      <p role="alert" className="text-sm font-bold text-[#9b1c13]">
        {t('detailsError')}
      </p>
    );
  }

  const { items, shipping } = order.data;
  return (
    <div className="flex flex-wrap gap-6">
      <section className="flex min-w-0 flex-[2_1_320px] flex-col gap-3">
        <h3 className="text-sm font-bold text-[#24125F]">{t('products')}</h3>
        <ul className="flex flex-col gap-2.5">
          {items.map((line) => (
            <li key={line.productId} className="flex items-center gap-3">
              <div className="relative size-12 flex-none overflow-hidden rounded-xl bg-[#F6F3FD]">
                <ProductImage
                  src={line.imageUrl}
                  alt=""
                  fill
                  sizes="48px"
                  className="object-cover"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{locale === 'ar' ? line.nameAr : line.nameEn}</span>
                <span className="text-[13px] text-[#5B4F7A]">
                  {t('lineSummary', {
                    price: formatPrice(line.unitPriceEgp, locale),
                    quantity: line.quantity,
                  })}
                </span>
              </div>
              <span className="font-semibold whitespace-nowrap">
                {formatPrice(line.lineTotalEgp, locale)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-[1_1_220px] flex-col gap-2">
        <h3 className="text-sm font-bold text-[#24125F]">{t('shipsTo')}</h3>
        <address className="flex flex-col gap-0.5 text-sm not-italic">
          <span className="font-semibold">{shipping.fullName}</span>
          <span>{shipping.addressLine}</span>
          <span>{shipping.city}</span>
          <span>
            {t('phone')}: <span dir="ltr">{shipping.phone}</span>
          </span>
        </address>
        {actions}
      </section>
    </div>
  );
}
