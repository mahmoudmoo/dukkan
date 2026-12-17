import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type OrderDetail,
  OrderDetailSchema,
  type OrderPage,
  OrderPageSchema,
} from '@dukkan/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { OrderIdParamsDto, OrderListQueryDto } from './dto/orders.dto';
import { OrdersService } from './orders.service';

import type { AuthPrincipal } from '../auth/principal';

const doc = (schema: z.ZodType) => ({ schema: z.toJSONSchema(schema) as Record<string, unknown> });

/** The signed-in shopper's own orders. Responses hold delivery details, so nothing caches them. */
@ApiTags('orders')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('CUSTOMER')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'My orders, newest first' })
  @ApiOkResponse(doc(OrderPageSchema))
  list(@CurrentUser() user: AuthPrincipal, @Query() query: OrderListQueryDto): Promise<OrderPage> {
    return this.orders.listMine(user.userId, query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One of my orders, with the prices and photos it was placed with' })
  @ApiOkResponse(doc(OrderDetailSchema))
  @ApiNotFoundResponse({ description: "`ORDER_NOT_FOUND`, also for another shopper's order" })
  get(@CurrentUser() user: AuthPrincipal, @Param() params: OrderIdParamsDto): Promise<OrderDetail> {
    return this.orders.getMine(user.userId, params.id);
  }
}
