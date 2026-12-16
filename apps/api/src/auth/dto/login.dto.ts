import { LoginSchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class LoginDto extends createZodDto(LoginSchema) {}
