import { AssistantActionParamsSchema, AssistantMessageInputSchema } from '@dukkan/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AssistantMessageDto extends createZodDto(AssistantMessageInputSchema) {}
export class AssistantActionParamsDto extends createZodDto(AssistantActionParamsSchema) {}
