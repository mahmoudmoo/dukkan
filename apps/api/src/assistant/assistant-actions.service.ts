import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  type AssistantConfirmResponse,
  type AssistantRejectResponse,
  ErrorCode,
} from '@dukkan/shared';

import { CartService, type Shopper } from '../cart/cart.service';
import { Clock } from '../common/time/clock';
import { type ActionRecord, AssistantRepository } from './assistant.repository';

/** The answer plus what the guest cookie should become (see `CartResult`). */
export interface ActionResult<T> {
  response: T;
  guestCartId?: string | null;
}

function actionNotFound(): NotFoundException {
  return new NotFoundException({
    code: ErrorCode.ACTION_NOT_FOUND,
    message: 'No such suggestion in your cart',
  });
}

function actionExpired(): ConflictException {
  return new ConflictException({
    code: ErrorCode.ACTION_EXPIRED,
    message: 'This suggestion expired. Ask the assistant again.',
  });
}

function alreadyHandled(): ConflictException {
  return new ConflictException({
    code: ErrorCode.ACTION_ALREADY_HANDLED,
    message: 'This suggestion was already answered',
  });
}

/**
 * The shopper's answer to an assistant proposal. This is the only path from the assistant to the
 * cart, and it starts with the shopper's own tap: the model has no way to call it.
 */
@Injectable()
export class AssistantActionsService {
  constructor(
    private readonly repository: AssistantRepository,
    private readonly carts: CartService,
    private readonly clock: Clock,
  ) {}

  /**
   * Adds the proposed units through `CartService.addItem`, so the cart's own rules apply (line
   * capped at 10 and at stock, 30 products at most). Confirming an already confirmed action is a
   * no-op that returns the current count, so a double tap adds once.
   *
   * @throws NotFoundException 404 `ACTION_NOT_FOUND` when the action is not in this shopper's cart.
   * @throws ConflictException 409 `ACTION_EXPIRED` after 10 minutes, 409 `ACTION_ALREADY_HANDLED`
   * when it was rejected; the cart's own 404/409 when the product is gone or sold out.
   */
  async confirm(shopper: Shopper, id: string): Promise<ActionResult<AssistantConfirmResponse>> {
    const action = await this.ownAction(shopper, id);
    const now = this.clock.now();
    if (action.status === 'CONFIRMED') return this.confirmed(shopper);
    await this.assertPending(action, now);

    // Claim first (one conditional update), then write the cart: of two racing confirms only
    // the one that moved PENDING → CONFIRMED adds, so the line is added to exactly once.
    if (!(await this.repository.resolvePending(action.id, 'CONFIRMED', now))) {
      return this.afterLostRace(shopper, action.id, 'CONFIRMED');
    }
    try {
      const result = await this.carts.addItem(shopper, {
        productId: action.productId,
        quantity: action.quantity,
      });
      return {
        response: { status: 'CONFIRMED', cartItemCount: result.cart.itemCount },
        ...(result.guestCartId === undefined ? {} : { guestCartId: result.guestCartId }),
      };
    } catch (error) {
      // Sold out or hidden meanwhile: nothing was added, so the proposal is open again.
      await this.repository.reopen(action.id);
      throw error;
    }
  }

  /**
   * Declines the proposal; the cart is not touched. Rejecting twice is a no-op.
   *
   * @throws NotFoundException 404 `ACTION_NOT_FOUND` when the action is not in this shopper's cart.
   * @throws ConflictException 409 `ACTION_EXPIRED`, or 409 `ACTION_ALREADY_HANDLED` once confirmed.
   */
  async reject(shopper: Shopper, id: string): Promise<ActionResult<AssistantRejectResponse>> {
    const action = await this.ownAction(shopper, id);
    const now = this.clock.now();
    if (action.status === 'REJECTED') return { response: { status: 'REJECTED' } };
    await this.assertPending(action, now);
    if (!(await this.repository.resolvePending(action.id, 'REJECTED', now))) {
      await this.afterLostRace(shopper, action.id, 'REJECTED');
    }
    return { response: { status: 'REJECTED' } };
  }

  /**
   * The action, if it belongs to the caller's cart. Another shopper's action answers exactly like
   * a missing one (404), so action ids cannot be probed.
   */
  private async ownAction(shopper: Shopper, id: string): Promise<ActionRecord> {
    const cartId = await this.carts.findCartId(shopper);
    if (cartId === null) throw actionNotFound();
    const action = await this.repository.findAction(id);
    if (action?.cartId !== cartId) throw actionNotFound();
    return action;
  }

  /** @throws 409 unless the action is still `PENDING` and unexpired (marking it expired). */
  private async assertPending(action: ActionRecord, now: Date): Promise<void> {
    if (action.status === 'EXPIRED') throw actionExpired();
    if (action.status !== 'PENDING') throw alreadyHandled();
    if (action.expiresAt.getTime() <= now.getTime()) {
      await this.repository.expire(action.id, now);
      throw actionExpired();
    }
  }

  /**
   * Another request resolved the action between our read and our update (or it just expired):
   * read it again and answer as if this request came second.
   */
  private async afterLostRace(
    shopper: Shopper,
    id: string,
    wanted: 'CONFIRMED',
  ): Promise<ActionResult<AssistantConfirmResponse>>;
  private async afterLostRace(shopper: Shopper, id: string, wanted: 'REJECTED'): Promise<void>;
  private async afterLostRace(
    shopper: Shopper,
    id: string,
    wanted: 'CONFIRMED' | 'REJECTED',
  ): Promise<ActionResult<AssistantConfirmResponse> | void> {
    const now = this.clock.now();
    const current = await this.repository.findAction(id);
    if (current?.status === wanted) {
      return wanted === 'CONFIRMED' ? this.confirmed(shopper) : undefined;
    }
    if (current === null) throw actionNotFound();
    if (current.status === 'PENDING') await this.repository.expire(id, now);
    if (current.status === 'PENDING' || current.status === 'EXPIRED') throw actionExpired();
    throw alreadyHandled();
  }

  private async confirmed(shopper: Shopper): Promise<ActionResult<AssistantConfirmResponse>> {
    const { cart } = await this.carts.view(shopper);
    return { response: { status: 'CONFIRMED', cartItemCount: cart.itemCount } };
  }
}
