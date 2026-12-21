import { PasswordResetConfirmSchema, PasswordResetRequestSchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class PasswordResetRequestDto extends createZodDto(PasswordResetRequestSchema) {}
export class PasswordResetConfirmDto extends createZodDto(PasswordResetConfirmSchema) {}
