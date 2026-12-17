import {
  AdminOrderListQuerySchema,
  CheckoutSchema,
  OrderIdParamsSchema,
  OrderListQuerySchema,
  OrderStatusUpdateSchema,
} from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class CheckoutDto extends createZodDto(CheckoutSchema) {}
export class OrderListQueryDto extends createZodDto(OrderListQuerySchema) {}
export class OrderIdParamsDto extends createZodDto(OrderIdParamsSchema) {}
export class AdminOrderListQueryDto extends createZodDto(AdminOrderListQuerySchema) {}
export class OrderStatusUpdateDto extends createZodDto(OrderStatusUpdateSchema) {}
