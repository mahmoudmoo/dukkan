import { describe, expect, it } from 'vitest';

import {
  AdminOrderListQuerySchema,
  canMoveOrder,
  CheckoutSchema,
  EgyptianMobileSchema,
  FREE_SHIPPING_MIN_EGP,
  IdempotencyKeySchema,
  ORDER_STATUSES,
  OrderListQuerySchema,
  type OrderStatus,
  SHIPPING_FEE_EGP,
  shippingFor,
  TEST_CARDS,
  TestCardSchema,
} from './orders';

const shipping = {
  fullName: 'Mahmoud Ahmed',
  phone: '01001234567',
  city: 'Cairo',
  addressLine: '12 Tahrir Street, flat 4',
};
const payment = { cardNumber: TEST_CARDS.approved, expMonth: 12, expYear: 2030, cvc: '123' };

describe('shippingFor', () => {
  it('charges the flat fee below the free-shipping line and nothing from it', () => {
    expect(shippingFor(1)).toBe(SHIPPING_FEE_EGP);
    expect(shippingFor(FREE_SHIPPING_MIN_EGP - 1)).toBe(SHIPPING_FEE_EGP);
    expect(shippingFor(FREE_SHIPPING_MIN_EGP)).toBe(0);
    expect(shippingFor(9_999)).toBe(0);
  });

  it('charges nothing when there is nothing to ship', () => {
    expect(shippingFor(0)).toBe(0);
  });
});

describe('canMoveOrder', () => {
  const allowed = new Set(['NEW>SHIPPED', 'NEW>CANCELLED', 'SHIPPED>DELIVERED']);
  const pairs = ORDER_STATUSES.flatMap((from) =>
    ORDER_STATUSES.map((to): [OrderStatus, OrderStatus] => [from, to]),
  );

  it.each(pairs)('%s → %s follows the transition table', (from, to) => {
    expect(canMoveOrder(from, to)).toBe(allowed.has(`${from}>${to}`));
  });
});

describe('EgyptianMobileSchema', () => {
  it.each([
    ['01001234567', '01001234567'],
    ['0111 234 5678', '01112345678'],
    ['012-1234-5678', '01212345678'],
    ['+201512345678', '01512345678'],
    ['00201001234567', '01001234567'],
    ['201001234567', '01001234567'],
  ])('accepts %s as %s', (input, stored) => {
    expect(EgyptianMobileSchema.parse(input)).toBe(stored);
  });

  it.each(['0100123456', '010012345678', '01301234567', '+441001234567', 'phone', ''])(
    'refuses %s',
    (input) => {
      expect(EgyptianMobileSchema.safeParse(input).success).toBe(false);
    },
  );
});

describe('TestCardSchema', () => {
  it('accepts a card typed with spaces and keeps only the digits', () => {
    expect(TestCardSchema.parse({ ...payment, cardNumber: '4242 4242 4242 4242' }).cardNumber).toBe(
      TEST_CARDS.approved,
    );
  });

  it.each([
    ['a short number', { cardNumber: '4242' }],
    ['letters', { cardNumber: '4242abcd42424242' }],
    ['month 13', { expMonth: 13 }],
    ['a 2-digit CVC', { cvc: '12' }],
    ['a 5-digit CVC', { cvc: '12345' }],
  ])('refuses %s', (_label, change) => {
    expect(TestCardSchema.safeParse({ ...payment, ...change }).success).toBe(false);
  });
});

describe('CheckoutSchema', () => {
  it('trims the delivery details and strips anything price-like', () => {
    const parsed = CheckoutSchema.parse({
      shipping: { ...shipping, fullName: '  Mahmoud Ahmed ', priceEgp: 1 },
      payment,
      totalEgp: 1,
      items: [{ productId: 'x', priceEgp: 1 }],
    });
    expect(parsed).toEqual({ shipping, payment });
  });

  it.each([
    ['a missing address', { shipping: { ...shipping, addressLine: '' } }],
    ['a short name', { shipping: { ...shipping, fullName: 'Al' } }],
    ['no payment', { payment: undefined }],
  ])('refuses %s', (_label, change) => {
    expect(CheckoutSchema.safeParse({ shipping, payment, ...change }).success).toBe(false);
  });
});

describe('IdempotencyKeySchema', () => {
  it('accepts a UUID only', () => {
    expect(IdempotencyKeySchema.safeParse('8f14e45f-ceea-467f-a0e6-7e3c2a1b5d90').success).toBe(
      true,
    );
    expect(IdempotencyKeySchema.safeParse('retry-1').success).toBe(false);
  });
});

describe('order list queries', () => {
  it('default to the first page and coerce the query string', () => {
    expect(OrderListQuerySchema.parse({})).toEqual({ page: 1 });
    expect(AdminOrderListQuerySchema.parse({ status: 'SHIPPED', page: '2' })).toEqual({
      status: 'SHIPPED',
      page: 2,
    });
  });

  it('refuse an unknown status', () => {
    expect(AdminOrderListQuerySchema.safeParse({ status: 'LOST' }).success).toBe(false);
  });
});
