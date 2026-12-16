import {
  AdminProductListQuerySchema,
  ProductCreateSchema,
  ProductIdParamsSchema,
  ProductListQuerySchema,
  ProductSlugParamsSchema,
  ProductUpdateSchema,
} from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class ProductListQueryDto extends createZodDto(ProductListQuerySchema) {}
export class ProductSlugParamsDto extends createZodDto(ProductSlugParamsSchema) {}
export class AdminProductListQueryDto extends createZodDto(AdminProductListQuerySchema) {}
export class ProductIdParamsDto extends createZodDto(ProductIdParamsSchema) {}
export class ProductCreateDto extends createZodDto(ProductCreateSchema) {}
export class ProductUpdateDto extends createZodDto(ProductUpdateSchema) {}
