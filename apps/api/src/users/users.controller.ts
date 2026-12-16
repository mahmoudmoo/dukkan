import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, type Me, MeSchema } from '@dukkan/shared';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UsersService } from './users.service';

import type { AuthPrincipal } from '../auth/principal';

/**
 * The signed-in user's own profile, for every role. The user id always comes from the access
 * token (`@CurrentUser()`), so there is no way to address another account here.
 */
@ApiTags('me')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiOkResponse({ schema: z.toJSONSchema(MeSchema) as Record<string, unknown> })
  me(@CurrentUser() principal: AuthPrincipal): Promise<Me> {
    return this.users.me(principal);
  }
}
