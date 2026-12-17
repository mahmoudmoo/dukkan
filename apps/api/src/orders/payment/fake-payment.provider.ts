import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { TEST_CARDS } from '@dukkan/shared';

import { Clock } from '../../common/time/clock';

import type { ChargeRequest, ChargeResult, PaymentProvider } from './payment-provider';

/** Card brand from the number's prefix (receipt display only). */
export function cardBrandOf(cardNumber: string): string {
  if (cardNumber.startsWith('4')) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(cardNumber)) return 'mastercard';
  if (/^3[47]/.test(cardNumber)) return 'amex';
  return 'card';
}

/**
 * The built-in test-mode provider (ADR 0004): no third party, no real money. `4242 4242 4242 4242`
 * is approved and `4000 0000 0000 0002` declined; any other number is declined too, so a real
 * card typed by mistake never goes anywhere. An expired date is declined like a real card.
 */
@Injectable()
export class FakePaymentProvider implements PaymentProvider {
  constructor(private readonly clock: Clock) {}

  charge({ card }: ChargeRequest): Promise<ChargeResult> {
    if (card.cardNumber !== TEST_CARDS.approved && card.cardNumber !== TEST_CARDS.declined) {
      return Promise.resolve({ status: 'declined', reason: 'unknown_test_card' });
    }
    const now = this.clock.now();
    const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
    if (card.expYear * 12 + card.expMonth < thisMonth) {
      return Promise.resolve({ status: 'declined', reason: 'expired_card' });
    }
    if (card.cardNumber === TEST_CARDS.declined) {
      return Promise.resolve({ status: 'declined', reason: 'card_declined' });
    }
    return Promise.resolve({
      status: 'succeeded',
      reference: `fake_ch_${randomBytes(12).toString('hex')}`,
      cardBrand: cardBrandOf(card.cardNumber),
      cardLast4: card.cardNumber.slice(-4),
    });
  }
}
