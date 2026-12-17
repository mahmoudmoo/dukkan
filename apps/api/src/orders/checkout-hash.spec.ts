import { type CheckoutInput, TEST_CARDS } from '@dukkan/shared';

import { checkoutRequestHash } from './checkout-hash';

const input: CheckoutInput = {
  shipping: {
    fullName: 'Mahmoud Ahmed',
    phone: '01001234567',
    city: 'Cairo',
    addressLine: '12 Tahrir Street',
  },
  payment: { cardNumber: TEST_CARDS.approved, expMonth: 12, expYear: 2030, cvc: '123' },
};

describe('checkoutRequestHash (unit)', () => {
  it('is a stable SHA-256 hex digest', () => {
    expect(checkoutRequestHash(input)).toMatch(/^[0-9a-f]{64}$/);
    expect(checkoutRequestHash(structuredClone(input))).toBe(checkoutRequestHash(input));
  });

  it('ignores the order the client sent the fields in', () => {
    const reordered: CheckoutInput = {
      payment: { cvc: '123', expYear: 2030, expMonth: 12, cardNumber: TEST_CARDS.approved },
      shipping: {
        addressLine: '12 Tahrir Street',
        city: 'Cairo',
        phone: '01001234567',
        fullName: 'Mahmoud Ahmed',
      },
    };
    expect(checkoutRequestHash(reordered)).toBe(checkoutRequestHash(input));
  });

  it.each([
    ['name', { shipping: { ...input.shipping, fullName: 'Sara Ali' } }],
    ['phone', { shipping: { ...input.shipping, phone: '01112345678' } }],
    ['city', { shipping: { ...input.shipping, city: 'Giza' } }],
    ['address', { shipping: { ...input.shipping, addressLine: '1 Nile Street' } }],
    ['card', { payment: { ...input.payment, cardNumber: TEST_CARDS.declined } }],
    ['expiry', { payment: { ...input.payment, expYear: 2031 } }],
  ])('changes when the %s changes', (_field, change) => {
    expect(checkoutRequestHash({ ...input, ...change })).not.toBe(checkoutRequestHash(input));
  });

  it('never depends on the full card number or the CVC', () => {
    const sameLast4 = { ...input.payment, cardNumber: '4000056655664242', cvc: '999' };
    expect(checkoutRequestHash({ ...input, payment: sameLast4 })).toBe(checkoutRequestHash(input));
  });
});
