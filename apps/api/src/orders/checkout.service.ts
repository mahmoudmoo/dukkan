import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';

import { type CheckoutInput, type CheckoutResult, ErrorCode } from '@dukkan/shared';

import { CatalogCache } from '../cache/catalog-cache';
import { mapPrismaError } from '../database/prisma-errors';
import { checkoutRequestHash } from './checkout-hash';
import { toCheckoutResult } from './order-mappers';
import { orderTotals } from './order-totals';
import {
  type CheckoutTransaction,
  type OrderItemRecord,
  OrdersRepository,
} from './orders.repository';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment/payment-provider';

export interface CheckoutOutcome {
  /** `false` when an idempotent retry returned the order an earlier request created. */
  created: boolean;
  result: CheckoutResult;
}

const productIdDetails = (ids: readonly string[]) =>
  ids.map((id) => ({ path: 'productId', message: id }));

/**
 * Turns the shopper's cart into a paid order (Standards §10): never oversell, never charge
 * twice, and keep the prices the order was placed at.
 *
 * Everything runs in one transaction, in this order: lock the shopper's checkouts → replay an
 * order already made with this `Idempotency-Key` → read the cart → take the units of every line
 * with a conditional update (lines in product-id order, so two checkouts never wait on each
 * other in a circle) → compute the totals from the prices read under that lock → charge the
 * card → write the order with its snapshots → empty the cart. Any failure (out of stock,
 * declined card, a crash) rolls back every write, so stock and cart are exactly as before.
 */
@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly orders: OrdersRepository,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
    private readonly cache: CatalogCache,
  ) {}

  /**
   * @throws BadRequestException 400 `CART_EMPTY` when there is nothing to buy.
   * @throws ConflictException 409 `CART_CHANGED` (a product was taken off sale) or
   *   `OUT_OF_STOCK` (fewer units left than the cart asks for), with the product ids.
   * @throws HttpException 402 `PAYMENT_DECLINED` when the card is refused; nothing is written.
   * @throws UnprocessableEntityException 422 `IDEMPOTENCY_MISMATCH` when the key was already used
   *   for a different checkout.
   */
  async checkout(
    userId: string,
    idempotencyKey: string,
    input: CheckoutInput,
  ): Promise<CheckoutOutcome> {
    const requestHash = checkoutRequestHash(input);
    let outcome: CheckoutOutcome;
    try {
      outcome = await this.orders.runCheckout((tx) =>
        this.inTransaction(tx, userId, idempotencyKey, requestHash, input),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
    // Stock changed, so "Only 3 left" and "Out of stock" on the storefront must be read again.
    if (outcome.created) await this.cache.invalidate();
    return outcome;
  }

  private async inTransaction(
    tx: CheckoutTransaction,
    userId: string,
    idempotencyKey: string,
    requestHash: string,
    input: CheckoutInput,
  ): Promise<CheckoutOutcome> {
    await tx.lockShopper(userId);

    const existing = await tx.findByIdempotencyKey(userId, idempotencyKey);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new UnprocessableEntityException({
          code: ErrorCode.IDEMPOTENCY_MISMATCH,
          message: 'This checkout key was already used for a different order.',
        });
      }
      return { created: false, result: toCheckoutResult(existing) };
    }

    const cart = await tx.cart(userId);
    if (!cart || cart.lines.length === 0) {
      throw new BadRequestException({ code: ErrorCode.CART_EMPTY, message: 'Your cart is empty.' });
    }
    const offSale = cart.lines.filter((line) => !line.active).map((line) => line.productId);
    if (offSale.length > 0) {
      throw new ConflictException({
        code: ErrorCode.CART_CHANGED,
        message: 'Some products in your cart are no longer for sale. Please review your cart.',
        details: productIdDetails(offSale),
      });
    }

    const lines = [...cart.lines].sort((a, b) => (a.productId < b.productId ? -1 : 1));
    const items: OrderItemRecord[] = [];
    const short: string[] = [];
    for (const line of lines) {
      const product = await tx.reserveStock(line.productId, line.quantity);
      if (product) {
        items.push({
          productId: product.id,
          nameAr: product.nameAr,
          nameEn: product.nameEn,
          imageUrl: product.imageUrl,
          priceEgp: product.priceEgp,
          quantity: line.quantity,
        });
      } else {
        short.push(line.productId);
      }
    }
    if (short.length > 0) {
      throw new ConflictException({
        code: ErrorCode.OUT_OF_STOCK,
        message: 'Some products in your cart do not have enough units left.',
        details: productIdDetails(short),
      });
    }

    const totals = orderTotals(items);
    const charge = await this.payments.charge({
      amountEgp: totals.totalEgp,
      card: input.payment,
      idempotencyKey,
    });
    if (charge.status === 'declined') {
      this.logger.log({ userId, reason: charge.reason }, 'Payment declined');
      throw new HttpException(
        {
          code: ErrorCode.PAYMENT_DECLINED,
          message: 'Your card was declined. Nothing was charged.',
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const order = await tx.createOrder({
      userId,
      idempotencyKey,
      requestHash,
      ...totals,
      fullName: input.shipping.fullName,
      phone: input.shipping.phone,
      city: input.shipping.city,
      address: input.shipping.addressLine,
      paymentRef: charge.reference,
      cardBrand: charge.cardBrand,
      cardLast4: charge.cardLast4,
      items,
    });
    await tx.clearCart(cart.id);
    return { created: true, result: toCheckoutResult(order) };
  }
}
