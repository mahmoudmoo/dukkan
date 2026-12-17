import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import { type Cart, CART_CSRF_HEADER, CART_CSRF_VALUE, CartSchema } from '@dukkan/shared';

import { AllowGuest } from '../auth/decorators/allow-guest.decorator';
import { OptionalUser } from '../auth/decorators/current-user.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { CartCookies } from './cart-cookies';
import { CartCsrfGuard } from './cart-csrf.guard';
import { type CartResult, CartService, type Shopper } from './cart.service';
import { CartAddItemDto, CartItemParamsDto, CartSetQuantityDto } from './dto/cart.dto';

import type { AuthPrincipal } from '../auth/principal';
import type { Request, Response } from 'express';

/**
 * Cart writes per signed-in user (guests: per IP). A person changes a cart a few times a minute;
 * this only stops a script hammering the stock checks.
 */
export const CART_WRITE_RATE_LIMIT = { limit: 120, ttl: 60_000 } as const;

const CART_DOC = { schema: z.toJSONSchema(CartSchema) as Record<string, unknown> };
const CSRF_DOC = {
  name: CART_CSRF_HEADER,
  required: true,
  description: `Must be \`${CART_CSRF_VALUE}\` (CSRF defense; 403 without it)`,
};

/**
 * The shopper's cart. Guests are identified by the `dk_cart` cookie (set on their first write),
 * signed-in shoppers by their session; nobody can name a cart id, so nobody can reach another
 * shopper's cart. Every write needs the `X-Requested-With: dukkan` header and returns the cart.
 */
@ApiTags('cart')
@AllowGuest()
@Controller('cart')
export class CartController {
  constructor(
    private readonly carts: CartService,
    private readonly cookies: CartCookies,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The cart with current prices; unavailable lines leave the subtotal' })
  @ApiOkResponse(CART_DOC)
  async view(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Cart> {
    return this.respond(res, await this.carts.view(this.shopper(user, req)));
  }

  @Post('items')
  @HttpCode(HttpStatus.OK)
  @UseGuards(CartCsrfGuard, UserThrottlerGuard)
  @Throttle({ default: CART_WRITE_RATE_LIMIT })
  @ApiHeader(CSRF_DOC)
  @ApiTooManyRequestsResponse({ description: 'More than 120 cart changes a minute' })
  @ApiOperation({
    summary: 'Add units of a product',
    description: 'Adds to an existing line; a line is capped at 10 and at the units in stock.',
  })
  @ApiOkResponse(CART_DOC)
  @ApiNotFoundResponse({ description: '`PRODUCT_NOT_FOUND`: unknown or hidden product' })
  @ApiConflictResponse({ description: '`OUT_OF_STOCK`, or `CART_FULL` (30 products already)' })
  @ApiForbiddenResponse({ description: 'Missing CSRF header or disallowed origin' })
  async addItem(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Body() body: CartAddItemDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Cart> {
    return this.respond(res, await this.carts.addItem(this.shopper(user, req), body));
  }

  @Patch('items/:productId')
  @UseGuards(CartCsrfGuard, UserThrottlerGuard)
  @Throttle({ default: CART_WRITE_RATE_LIMIT })
  @ApiHeader(CSRF_DOC)
  @ApiTooManyRequestsResponse({ description: 'More than 120 cart changes a minute' })
  @ApiOperation({ summary: "Set a line's quantity (capped at the units in stock); 0 removes it" })
  @ApiOkResponse(CART_DOC)
  @ApiNotFoundResponse({ description: '`PRODUCT_NOT_FOUND`: not in this cart, or hidden' })
  @ApiConflictResponse({ description: '`OUT_OF_STOCK`' })
  @ApiForbiddenResponse({ description: 'Missing CSRF header or disallowed origin' })
  async setQuantity(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Param() params: CartItemParamsDto,
    @Body() body: CartSetQuantityDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Cart> {
    const shopper = this.shopper(user, req);
    return this.respond(
      res,
      await this.carts.setQuantity(shopper, params.productId, body.quantity),
    );
  }

  @Delete('items/:productId')
  @UseGuards(CartCsrfGuard, UserThrottlerGuard)
  @Throttle({ default: CART_WRITE_RATE_LIMIT })
  @ApiHeader(CSRF_DOC)
  @ApiTooManyRequestsResponse({ description: 'More than 120 cart changes a minute' })
  @ApiOperation({ summary: 'Remove a product from the cart' })
  @ApiOkResponse(CART_DOC)
  @ApiForbiddenResponse({ description: 'Missing CSRF header or disallowed origin' })
  async removeItem(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Param() params: CartItemParamsDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Cart> {
    return this.respond(
      res,
      await this.carts.removeItem(this.shopper(user, req), params.productId),
    );
  }

  @Delete()
  @UseGuards(CartCsrfGuard, UserThrottlerGuard)
  @Throttle({ default: CART_WRITE_RATE_LIMIT })
  @ApiHeader(CSRF_DOC)
  @ApiTooManyRequestsResponse({ description: 'More than 120 cart changes a minute' })
  @ApiOperation({ summary: 'Empty the cart' })
  @ApiOkResponse(CART_DOC)
  @ApiForbiddenResponse({ description: 'Missing CSRF header or disallowed origin' })
  async clear(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Cart> {
    return this.respond(res, await this.carts.clear(this.shopper(user, req)));
  }

  /** The account from the verified session wins; the cookie only identifies guests. */
  private shopper(user: AuthPrincipal | undefined, req: Request): Shopper {
    return user ? { userId: user.userId } : { guestCartId: this.cookies.read(req) };
  }

  private respond(res: Response, result: CartResult): Cart {
    if (typeof result.guestCartId === 'string') this.cookies.set(res, result.guestCartId);
    else if (result.guestCartId === null) this.cookies.clear(res);
    return result.cart;
  }
}
