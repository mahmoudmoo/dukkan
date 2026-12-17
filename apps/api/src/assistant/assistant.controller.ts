import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Param,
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
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  type AssistantConfirmResponse,
  AssistantConfirmResponseSchema,
  type AssistantMessageResponse,
  AssistantMessageResponseSchema,
  type AssistantRejectResponse,
  AssistantRejectResponseSchema,
  CART_CSRF_HEADER,
  CART_CSRF_VALUE,
} from '@dukkan/shared';

import { AllowGuest } from '../auth/decorators/allow-guest.decorator';
import { OptionalUser } from '../auth/decorators/current-user.decorator';
import { CartCookies } from '../cart/cart-cookies';
import { CartCsrfGuard } from '../cart/cart-csrf.guard';
import { type Shopper } from '../cart/cart.service';
import { AssistantActionsService } from './assistant-actions.service';
import { AssistantService } from './assistant.service';
import { AssistantActionParamsDto, AssistantMessageDto } from './dto/assistant.dto';

import type { AuthPrincipal } from '../auth/principal';
import type { Request, Response } from 'express';

const CSRF_DOC = {
  name: CART_CSRF_HEADER,
  required: true,
  description: `Must be \`${CART_CSRF_VALUE}\` (CSRF defense; 403 without it)`,
};
const NOT_FOUND_DOC = {
  description: "`ACTION_NOT_FOUND`: no such suggestion in this shopper's cart",
};
const doc = (schema: z.ZodType) => ({
  schema: z.toJSONSchema(schema) as Record<string, unknown>,
});

/**
 * The shopping assistant. Public like the cart: guests are identified by the cart cookie,
 * signed-in shoppers by their session. Every call needs the cart's CSRF header, since a message
 * can create the guest cart and a confirm writes to it.
 */
@ApiTags('assistant')
@AllowGuest()
@Controller('assistant')
@UseGuards(CartCsrfGuard)
@ApiHeader(CSRF_DOC)
@ApiForbiddenResponse({ description: 'Missing CSRF header or disallowed origin' })
export class AssistantController {
  constructor(
    private readonly assistant: AssistantService,
    private readonly actions: AssistantActionsService,
    private readonly cookies: CartCookies,
  ) {}

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Send the assistant a message',
    description:
      'Finds products with the real search and may propose an add-to-cart, which changes nothing until the shopper confirms it.',
  })
  @ApiOkResponse(doc(AssistantMessageResponseSchema))
  @ApiTooManyRequestsResponse({ description: '`RATE_LIMITED`: 15 messages per 10 minutes' })
  @ApiServiceUnavailableResponse({ description: '`ASSISTANT_UNAVAILABLE`: try again later' })
  async message(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Body() body: AssistantMessageDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AssistantMessageResponse> {
    const result = await this.assistant.message(this.shopper(user, req), body);
    this.setCookie(res, result.guestCartId);
    return result.response;
  }

  @Post('actions/:id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a proposal: adds it to the cart (a second confirm is a no-op)',
  })
  @ApiOkResponse(doc(AssistantConfirmResponseSchema))
  @ApiNotFoundResponse(NOT_FOUND_DOC)
  @ApiConflictResponse({
    description: '`ACTION_EXPIRED`, `ACTION_ALREADY_HANDLED`, or the cart’s own',
  })
  async confirm(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Param() params: AssistantActionParamsDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AssistantConfirmResponse> {
    const result = await this.actions.confirm(this.shopper(user, req), params.id);
    this.setCookie(res, result.guestCartId);
    return result.response;
  }

  @Post('actions/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a proposal; the cart is not touched' })
  @ApiOkResponse(doc(AssistantRejectResponseSchema))
  @ApiNotFoundResponse(NOT_FOUND_DOC)
  @ApiConflictResponse({ description: '`ACTION_EXPIRED` or `ACTION_ALREADY_HANDLED`' })
  async reject(
    @OptionalUser() user: AuthPrincipal | undefined,
    @Param() params: AssistantActionParamsDto,
    @Req() req: Request,
  ): Promise<AssistantRejectResponse> {
    return (await this.actions.reject(this.shopper(user, req), params.id)).response;
  }

  /** The account from the verified session wins; the cookie only identifies guests. */
  private shopper(user: AuthPrincipal | undefined, req: Request): Shopper {
    return user ? { userId: user.userId } : { guestCartId: this.cookies.read(req) };
  }

  private setCookie(res: Response, guestCartId: string | null | undefined): void {
    if (typeof guestCartId === 'string') this.cookies.set(res, guestCartId);
    else if (guestCartId === null) this.cookies.clear(res);
  }
}
