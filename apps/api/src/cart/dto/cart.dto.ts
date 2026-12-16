import { CartAddItemSchema, CartItemParamsSchema, CartSetQuantitySchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class CartAddItemDto extends createZodDto(CartAddItemSchema) {}
export class CartSetQuantityDto extends createZodDto(CartSetQuantitySchema) {}
export class CartItemParamsDto extends createZodDto(CartItemParamsSchema) {}
