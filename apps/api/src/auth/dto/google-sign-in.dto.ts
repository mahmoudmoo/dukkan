import { GoogleSignInSchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class GoogleSignInDto extends createZodDto(GoogleSignInSchema) {}
