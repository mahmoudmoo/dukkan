import { z } from 'zod';

import { pageOf, queryInt } from './catalog';

/** `GET /orders` page size (a shopper's own orders, newest first). */
export const ORDER_PAGE_SIZE = 10;
/** `GET /admin/orders` page size. */
export const ADMIN_ORDER_PAGE_SIZE = 20;
/** Orders of at least this subtotal ship free (prototype: "Free shipping over EGP 1,500"). */
export const FREE_SHIPPING_MIN_EGP = 1500;
/** Flat shipping fee below `FREE_SHIPPING_MIN_EGP`. */
export const SHIPPING_FEE_EGP = 50;

/**
 * Header `POST /checkout` requires: a UUID the page makes once per checkout attempt and resends on
 * every retry, so a double click or a retried request never creates a second order or charge.
 */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
export const IdempotencyKeySchema = z.uuid();

/**
 * The test cards of the built-in fake payment provider (ADR 0004). Test mode only: no real money
 * ever moves, and no other card number is accepted.
 */
export const TEST_CARDS = {
  approved: '4242424242424242',
  declined: '4000000000000002',
} as const;

/** Shipping for a subtotal: free from `FREE_SHIPPING_MIN_EGP`, and nothing to ship for 0. */
export function shippingFor(subtotalEgp: number): number {
  return subtotalEgp === 0 || subtotalEgp >= FREE_SHIPPING_MIN_EGP ? 0 : SHIPPING_FEE_EGP;
}

export const ORDER_STATUSES = ['NEW', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const PaymentStatusSchema = z.enum(['PENDING', 'PAID', 'FAILED']);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

/**
 * The only moves an admin can make: `NEW → SHIPPED → DELIVERED`, and `NEW → CANCELLED` (which puts
 * the units back in stock). Delivered and cancelled orders are final.
 */
export const ORDER_STATUS_TRANSITIONS: ReadonlyMap<OrderStatus, readonly OrderStatus[]> = new Map<
  OrderStatus,
  readonly OrderStatus[]
>([
  ['NEW', ['SHIPPED', 'CANCELLED']],
  ['SHIPPED', ['DELIVERED']],
  ['DELIVERED', []],
  ['CANCELLED', []],
]);

export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS.get(from)?.includes(to) ?? false;
}

/** Strips spaces and dashes people type inside numbers ("0100 123-4567"). */
const digitsOnly = (value: string) => value.replace(/[\s-]/g, '');

/**
 * An Egyptian mobile number (010, 011, 012 or 015 + 8 digits), typed with or without the +20 /
 * 0020 country code, stored in the local form `01XXXXXXXXX`.
 */
export const EgyptianMobileSchema = z
  .string()
  .trim()
  .max(20)
  .transform(digitsOnly)
  .pipe(z.string().regex(/^(?:\+20|0020|20)?0?1[0125]\d{8}$/, 'Enter an Egyptian mobile number'))
  .transform((value) => `0${value.slice(-10)}`);

/** Delivery details typed at checkout. */
export const ShippingDetailsSchema = z.object({
  fullName: z.string().trim().min(3).max(100),
  phone: EgyptianMobileSchema,
  city: z.string().trim().min(2).max(60),
  addressLine: z.string().trim().min(5).max(200),
});
export type ShippingDetails = z.infer<typeof ShippingDetailsSchema>;

/**
 * Card details for the fake test provider. They are used for the charge and dropped: only the
 * brand and last 4 digits are stored, and the API's logger redacts these field names.
 */
export const TestCardSchema = z.object({
  cardNumber: z
    .string()
    .max(30)
    .transform(digitsOnly)
    .pipe(z.string().regex(/^\d{12,19}$/, 'Enter the card number')),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int().min(2000).max(2100),
  cvc: z.string().regex(/^\d{3,4}$/, 'Enter the 3 or 4 digit code'),
});
export type TestCard = z.infer<typeof TestCardSchema>;

/**
 * `POST /checkout` body. Prices, totals and product ids are not part of it (unknown keys are
 * stripped): the server reads the shopper's cart and current prices itself.
 */
export const CheckoutSchema = z.object({
  shipping: ShippingDetailsSchema,
  payment: TestCardSchema,
});
export type CheckoutInput = z.infer<typeof CheckoutSchema>;

/** `POST /checkout` response: 201 for a new order, 200 when an idempotent retry finds it. */
export const CheckoutResultSchema = z.object({
  orderId: z.string(),
  number: z.string(),
  status: OrderStatusSchema,
  totalEgp: z.number().int(),
});
export type CheckoutResult = z.infer<typeof CheckoutResultSchema>;

/** An order id (Prisma cuid2). */
export const OrderIdSchema = z.string().regex(/^[a-z0-9]{20,40}$/);
/** `/orders/:id` and `/admin/orders/:id/status` path parameters. */
export const OrderIdParamsSchema = z.object({ id: OrderIdSchema });

/** Query of `GET /orders`. */
export const OrderListQuerySchema = z.object({ page: queryInt(1, 10_000).default(1) });
export type OrderListQuery = z.infer<typeof OrderListQuerySchema>;

/** Query of `GET /admin/orders`: every order, optionally of one status. */
export const AdminOrderListQuerySchema = z.object({
  status: OrderStatusSchema.optional(),
  page: queryInt(1, 10_000).default(1),
});
export type AdminOrderListQuery = z.infer<typeof AdminOrderListQuerySchema>;

/** `PATCH /admin/orders/:id/status` body. */
export const OrderStatusUpdateSchema = z.object({ status: OrderStatusSchema });
export type OrderStatusUpdateInput = z.infer<typeof OrderStatusUpdateSchema>;

/** An order in a list ("My orders"). */
export const OrderSummarySchema = z.object({
  id: z.string(),
  number: z.string(),
  status: OrderStatusSchema,
  paymentStatus: PaymentStatusSchema,
  totalEgp: z.number().int(),
  /** Units across every line. */
  itemCount: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;

/** A line of an order, as it was at checkout (name, price and photo are snapshots). */
export const OrderLineSchema = z.object({
  productId: z.string(),
  nameAr: z.string(),
  nameEn: z.string(),
  imageUrl: z.string(),
  unitPriceEgp: z.number().int(),
  quantity: z.number().int().min(1),
  lineTotalEgp: z.number().int(),
});
export type OrderLine = z.infer<typeof OrderLineSchema>;

/** `GET /orders/:id`. */
export const OrderDetailSchema = OrderSummarySchema.extend({
  subtotalEgp: z.number().int(),
  shippingEgp: z.number().int(),
  shipping: z.object({
    fullName: z.string(),
    phone: z.string(),
    city: z.string(),
    addressLine: z.string(),
  }),
  payment: z.object({
    status: PaymentStatusSchema,
    cardBrand: z.string().nullable(),
    cardLast4: z.string().nullable(),
  }),
  items: z.array(OrderLineSchema),
});
export type OrderDetail = z.infer<typeof OrderDetailSchema>;

export const OrderPageSchema = pageOf(OrderSummarySchema);
export type OrderPage = z.infer<typeof OrderPageSchema>;

/** An order in the admin list: who it ships to, without the phone or address. */
export const AdminOrderSummarySchema = OrderSummarySchema.extend({
  fullName: z.string(),
  city: z.string(),
});
export type AdminOrderSummary = z.infer<typeof AdminOrderSummarySchema>;

export const AdminOrderPageSchema = pageOf(AdminOrderSummarySchema);
export type AdminOrderPage = z.infer<typeof AdminOrderPageSchema>;
