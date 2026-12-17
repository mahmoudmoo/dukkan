import { describe, expect, it } from 'vitest';

import { CheckoutFormSchema, toCheckoutInput, type CheckoutFormValues } from './checkout-form';
import { CheckoutSchema, TEST_CARDS } from './orders';

const typed: CheckoutFormValues = {
  fullName: '  Mahmoud Ahmed ',
  phone: '+20 100 123-4567',
  city: 'Cairo',
  addressLine: '12 Tahrir Street, flat 4',
  cardNumber: '4242 4242 4242 4242',
  expiry: '07 / 31',
  cvc: '123',
};

describe('CheckoutFormSchema', () => {
  it('turns what the shopper typed into the checkout body the API accepts', () => {
    const body = toCheckoutInput(CheckoutFormSchema.parse(typed));

    expect(body).toEqual({
      shipping: {
        fullName: 'Mahmoud Ahmed',
        phone: '01001234567',
        city: 'Cairo',
        addressLine: '12 Tahrir Street, flat 4',
      },
      payment: { cardNumber: TEST_CARDS.approved, expMonth: 7, expYear: 2031, cvc: '123' },
    });
    expect(CheckoutSchema.parse(body)).toEqual(body);
  });

  it.each([
    ['fullName', 'Mo'],
    ['phone', '0100'],
    ['phone', '02 1234 5678'],
    ['city', ''],
    ['addressLine', 'abc'],
    ['cardNumber', '4242'],
    ['expiry', '13/30'],
    ['expiry', '0730'],
    ['expiry', '7/30'],
    ['cvc', '12'],
  ] as const)('refuses %s = %j, on that field', (field, value) => {
    const result = CheckoutFormSchema.safeParse({ ...typed, [field]: value });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([field]);
  });
});
