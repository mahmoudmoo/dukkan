import { Controller, Get, Header } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ACCESS_TOKEN_COOKIE, type AdminOverview, AdminOverviewSchema } from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { AdminOverviewService } from './admin-overview.service';

/** The admin dashboard's first screen. ADMIN only (a customer gets 403, a visitor 401). */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('ADMIN')
@Controller('admin/overview')
export class AdminOverviewController {
  constructor(private readonly overviewService: AdminOverviewService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: "Today's sales and counts (Africa/Cairo day) and the 5 newest orders",
  })
  @ApiOkResponse({ schema: z.toJSONSchema(AdminOverviewSchema) as Record<string, unknown> })
  overview(): Promise<AdminOverview> {
    return this.overviewService.overview();
  }
}
