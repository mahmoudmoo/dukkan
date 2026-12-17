import { Body, Controller, Get, Header, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type AdminOrderPage,
  AdminOrderPageSchema,
  type AdminOrderSummary,
  AdminOrderSummarySchema,
  OrderStatusUpdateSchema,
} from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { AdminOrderListQueryDto, OrderIdParamsDto, OrderStatusUpdateDto } from './dto/orders.dto';
import { OrdersService } from './orders.service';

const doc = (schema: z.ZodType) => ({ schema: z.toJSONSchema(schema) as Record<string, unknown> });

/**
 * Order management. `@Roles('ADMIN')` on the class covers every route (a customer gets 403, a
 * visitor 401).
 */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('ADMIN')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Every order, newest first, optionally of one status' })
  @ApiOkResponse(doc(AdminOrderPageSchema))
  list(@Query() query: AdminOrderListQueryDto): Promise<AdminOrderPage> {
    return this.orders.listAll(query);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Move an order: NEW → SHIPPED → DELIVERED, or NEW → CANCELLED (restocks)',
  })
  @ApiBody({ schema: z.toJSONSchema(OrderStatusUpdateSchema) as Record<string, unknown> })
  @ApiOkResponse(doc(AdminOrderSummarySchema))
  @ApiNotFoundResponse({ description: '`ORDER_NOT_FOUND`' })
  @ApiConflictResponse({ description: '`INVALID_STATUS_TRANSITION`' })
  changeStatus(
    @Param() params: OrderIdParamsDto,
    @Body() body: OrderStatusUpdateDto,
  ): Promise<AdminOrderSummary> {
    return this.orders.changeStatus(params.id, body.status);
  }
}
