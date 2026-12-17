import type {
  AdminOrderSummary,
  CheckoutResult,
  OrderDetail,
  OrderLine,
  OrderSummary,
} from '@dukkan/shared';

import type { OrderRecord, OrderSummaryRecord } from './orders.repository';

const unitsOf = (items: readonly { quantity: number }[]) =>
  items.reduce((sum, item) => sum + item.quantity, 0);

export function toCheckoutResult(order: OrderRecord): CheckoutResult {
  return {
    orderId: order.id,
    number: order.number,
    status: order.status,
    totalEgp: order.totalEgp,
  };
}

export function toOrderSummary(order: OrderSummaryRecord): OrderSummary {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    paymentStatus: order.paymentStatus,
    totalEgp: order.totalEgp,
    itemCount: unitsOf(order.items),
    createdAt: order.createdAt.toISOString(),
  };
}

/** The admin list shows who an order ships to, but not their phone or street address. */
export function toAdminOrderSummary(order: OrderSummaryRecord): AdminOrderSummary {
  return { ...toOrderSummary(order), fullName: order.fullName, city: order.city };
}

export function toOrderDetail(order: OrderRecord): OrderDetail {
  return {
    ...toOrderSummary(order),
    subtotalEgp: order.subtotalEgp,
    shippingEgp: order.shippingEgp,
    shipping: {
      fullName: order.fullName,
      phone: order.phone,
      city: order.city,
      addressLine: order.address,
    },
    payment: {
      status: order.paymentStatus,
      cardBrand: order.cardBrand,
      cardLast4: order.cardLast4,
    },
    items: order.items.map((item): OrderLine => ({
      productId: item.productId,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      imageUrl: item.imageUrl,
      unitPriceEgp: item.priceEgp,
      quantity: item.quantity,
      lineTotalEgp: item.priceEgp * item.quantity,
    })),
  };
}
