import { Injectable } from '@nestjs/common';

/**
 * Moves a guest cart into the account that just signed in. Auth calls it after signup, login and
 * Google sign-in with the `cart_id` cookie; the cart issue (DUK-10) provides the real
 * implementation, so auth never has to change for it.
 */
export interface CartMergeService {
  /**
   * @param userId the account that just signed in (from the database, never from the request).
   * @param guestCartId the guest cart cookie, `undefined` when the browser has none.
   */
  mergeGuestCart(userId: string, guestCartId: string | undefined): Promise<void>;
}

/** Injection token of the `CartMergeService`. */
export const CART_MERGE_SERVICE = Symbol('CART_MERGE_SERVICE');

/** Until carts exist there is nothing to merge. */
@Injectable()
export class NoopCartMergeService implements CartMergeService {
  mergeGuestCart(): Promise<void> {
    return Promise.resolve();
  }
}
