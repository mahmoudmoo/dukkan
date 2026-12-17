import { Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, type DemoResetResult, DemoResetResultSchema } from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { DemoResetService } from './demo-reset.service';

/** A reset rewrites 13 products and every order: once a minute per admin is plenty. */
export const DEMO_RESET_RATE_LIMIT = { limit: 1, ttl: 60_000 } as const;

/** Demo housekeeping for the admin dashboard. ADMIN only (a customer gets 403, a visitor 401). */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('ADMIN')
@Controller('admin')
export class AdminDemoController {
  constructor(private readonly demo: DemoResetService) {}

  @Post('reset-demo')
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: DEMO_RESET_RATE_LIMIT })
  @ApiOperation({
    summary: 'Put the demo store back as seeded',
    description:
      'Restores the 13 seeded products, deletes every order except the demo shopper’s two ' +
      'samples and writes the samples again. Users, carts and products added by an admin stay.',
  })
  @ApiOkResponse({ schema: z.toJSONSchema(DemoResetResultSchema) as Record<string, unknown> })
  @ApiTooManyRequestsResponse({ description: 'More than one reset a minute' })
  resetDemo(): Promise<DemoResetResult> {
    return this.demo.reset();
  }
}
