import { createHash } from 'node:crypto';

import type { CheckoutInput } from '@dukkan/shared';

/**
 * SHA-256 of what a checkout asked for, stored as `Order.requestHash` so a retry with the same
 * `Idempotency-Key` but a different body is refused (422) instead of returning the wrong order.
 *
 * The card number and CVC are left out on purpose: a hash of a 16-digit number can be reversed
 * by trying every number, which would amount to storing the card. The last 4 digits and the
 * expiry tell two cards apart well enough. Fields are listed explicitly, so the key order is
 * fixed whatever order the client sent them in.
 */
export function checkoutRequestHash(input: CheckoutInput): string {
  const { shipping, payment } = input;
  const canonical = JSON.stringify([
    shipping.fullName,
    shipping.phone,
    shipping.city,
    shipping.addressLine,
    payment.cardNumber.slice(-4),
    payment.expMonth,
    payment.expYear,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}
