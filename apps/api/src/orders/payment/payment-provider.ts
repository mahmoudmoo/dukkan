import type { TestCard } from '@dukkan/shared';

/** DI token of the active {@link PaymentProvider} (ADR 0004: the fake test-card provider). */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface ChargeRequest {
  /** What the server computed for the order; the client never sends an amount. */
  amountEgp: number;
  card: TestCard;
  /** The checkout's `Idempotency-Key`, so a provider that supports it never charges twice. */
  idempotencyKey: string;
}

/** Why a card was refused; logged and kept out of the response (the shopper sees one message). */
export type DeclineReason = 'card_declined' | 'expired_card' | 'unknown_test_card';

export type ChargeResult =
  | {
      status: 'succeeded';
      /** The provider's id for the charge (`Order.paymentRef`). */
      reference: string;
      /** Only the brand and the last 4 digits ever leave the provider. */
      cardBrand: string;
      cardLast4: string;
    }
  | { status: 'declined'; reason: DeclineReason };

/**
 * Takes the money for an order. Checkout only talks to this interface, so Stripe (test mode)
 * can be added later as another implementation without touching the checkout flow.
 */
export interface PaymentProvider {
  charge(request: ChargeRequest): Promise<ChargeResult>;
}
