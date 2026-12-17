import { FREE_SHIPPING_MIN_EGP, SHIPPING_FEE_EGP } from '@dukkan/shared';

import { orderTotals } from './order-totals';

describe('orderTotals (unit)', () => {
  it('adds price × quantity for every line and the shipping fee below the free line', () => {
    expect(
      orderTotals([
        { priceEgp: 450, quantity: 2 },
        { priceEgp: 99, quantity: 1 },
      ]),
    ).toEqual({
      subtotalEgp: 999,
      shippingEgp: SHIPPING_FEE_EGP,
      totalEgp: 999 + SHIPPING_FEE_EGP,
    });
  });

  it('ships free from the free-shipping line', () => {
    expect(orderTotals([{ priceEgp: FREE_SHIPPING_MIN_EGP, quantity: 1 }])).toEqual({
      subtotalEgp: FREE_SHIPPING_MIN_EGP,
      shippingEgp: 0,
      totalEgp: FREE_SHIPPING_MIN_EGP,
    });
  });

  it('is all zero for no lines', () => {
    expect(orderTotals([])).toEqual({ subtotalEgp: 0, shippingEgp: 0, totalEgp: 0 });
  });
});
