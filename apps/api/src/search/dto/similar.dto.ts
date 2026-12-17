import { SimilarProductsQuerySchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class SimilarProductsQueryDto extends createZodDto(SimilarProductsQuerySchema) {}
