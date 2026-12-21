import { ApiRequestError } from '@/lib/api/client';
import { ErrorCode } from '@dukkan/shared';

/**
 * What went wrong with a `POST /checkout`, as the page shows it:
 * - `cart`: products sold out or left the shop; the banner links back to the cart with them marked;
 * - `signedOut`: the session ended, so the page goes to sign-in;
 * - `message`: a banner with this message key; `retry` means the same attempt (same
 *   `Idempotency-Key`) can simply be sent again.
 */
export type CheckoutProblem =
  | { kind: 'cart'; key: 'outOfStock' | 'cartChanged'; productIds: string[] }
  | { kind: 'signedOut' }
  | {
      kind: 'message';
      key:
        | 'declined'
        | 'cartEmpty'
        | 'alreadyPlaced'
        | 'rateLimited'
        | 'adminAccount'
        | 'network'
        | 'generic';
    };

/** Maps a failed checkout by its stable error code (never by its message). */
export function checkoutProblem(error: Error): CheckoutProblem {
  if (!(error instanceof ApiRequestError)) return { kind: 'message', key: 'network' };
  if (error.status === 401) return { kind: 'signedOut' };
  const productIds = error.details.filter((d) => d.path === 'productId').map((d) => d.message);
  switch (error.code) {
    case ErrorCode.OUT_OF_STOCK:
      return { kind: 'cart', key: 'outOfStock', productIds };
    case ErrorCode.CART_CHANGED:
      return { kind: 'cart', key: 'cartChanged', productIds };
    case ErrorCode.PAYMENT_DECLINED:
      return { kind: 'message', key: 'declined' };
    case ErrorCode.CART_EMPTY:
      return { kind: 'message', key: 'cartEmpty' };
    case ErrorCode.IDEMPOTENCY_MISMATCH:
      return { kind: 'message', key: 'alreadyPlaced' };
    case ErrorCode.RATE_LIMITED:
      return { kind: 'message', key: 'rateLimited' };
    // Checkout is for customer accounts only; an admin gets 403.
    case ErrorCode.FORBIDDEN:
      return { kind: 'message', key: 'adminAccount' };
    default:
      return { kind: 'message', key: error.status >= 500 ? 'network' : 'generic' };
  }
}

/** The cart page link that marks the products a checkout refused. */
export function cartReviewHref(productIds: readonly string[]): string {
  return productIds.length === 0
    ? '/cart'
    : `/cart?review=${productIds.map(encodeURIComponent).join(',')}`;
}
