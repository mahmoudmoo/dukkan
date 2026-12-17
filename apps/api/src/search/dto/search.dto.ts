import { SearchQuerySchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class SearchQueryDto extends createZodDto(SearchQuerySchema) {}
