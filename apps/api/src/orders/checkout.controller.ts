import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type CheckoutResult,
  CheckoutResultSchema,
  CheckoutSchema,
  ErrorCode,
  IDEMPOTENCY_KEY_HEADER,
  IdempotencyKeySchema,
} from '@dukkan/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { CheckoutService } from './checkout.service';
import { CheckoutDto } from './dto/orders.dto';

import type { AuthPrincipal } from '../auth/principal';
import type { Response } from 'express';

/** Standards §10: orders 10/min/user. */
export const CHECKOUT_RATE_LIMIT = { limit: 10, ttl: 60_000 } as const;

const RESULT_DOC = { schema: z.toJSONSchema(CheckoutResultSchema) as Record<string, unknown> };

/**
 * @throws BadRequestException 400 `VALIDATION_ERROR` when the header is missing or not a UUID.
 */
export function parseIdempotencyKey(value: unknown): string {
  const parsed = IdempotencyKeySchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_ERROR,
      message: `The ${IDEMPOTENCY_KEY_HEADER} header must be a UUID`,
      details: [{ path: IDEMPOTENCY_KEY_HEADER, message: 'Expected a UUID' }],
    });
  }
  return parsed.data;
}

/**
 * Placing an order. Customers only (`@Roles('CUSTOMER')`). The global `OriginGuard` and the
 * `SameSite=Lax` session cookie stop cross-site requests, and the custom `Idempotency-Key`
 * header could only be sent cross-site after a CORS preflight the allow-list refuses.
 */
@ApiTags('orders')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CUSTOMER')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkouts: CheckoutService) {}

  @Post()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: CHECKOUT_RATE_LIMIT })
  @ApiOperation({
    summary: "Turn the shopper's cart into a paid order (test card only)",
    description:
      'Totals come from the server. A retry with the same key and body returns the same order ' +
      '(200) and never charges twice.',
  })
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true, description: 'A UUID per checkout' })
  @ApiBody({ schema: z.toJSONSchema(CheckoutSchema, { io: 'input' }) as Record<string, unknown> })
  @ApiCreatedResponse({ ...RESULT_DOC, description: 'The order was placed and paid' })
  @ApiOkResponse({ ...RESULT_DOC, description: 'Retry: the order this key already placed' })
  @ApiResponse({ status: 400, description: '`CART_EMPTY`, or `VALIDATION_ERROR`' })
  @ApiResponse({ status: 402, description: '`PAYMENT_DECLINED`: nothing was charged or written' })
  @ApiConflictResponse({ description: '`OUT_OF_STOCK` or `CART_CHANGED`, with product ids' })
  @ApiUnprocessableEntityResponse({ description: '`IDEMPOTENCY_MISMATCH`' })
  @ApiTooManyRequestsResponse({ description: 'More than 10 checkouts a minute' })
  async checkout(
    @CurrentUser() user: AuthPrincipal,
    @Headers(IDEMPOTENCY_KEY_HEADER.toLowerCase()) key: unknown,
    @Body() body: CheckoutDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CheckoutResult> {
    const outcome = await this.checkouts.checkout(user.userId, parseIdempotencyKey(key), body);
    res.status(outcome.created ? 201 : 200);
    return outcome.result;
  }
}
