import { Controller, Get, Header, InternalServerErrorException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController } from '@nestjs/swagger';

import { Public } from '../auth/decorators/public.decorator';
import { CronSecretGuard } from './cron-secret.guard';
import { DailyCronService, type DailyCronReport } from './daily-cron.service';

/**
 * Called once a day by Vercel Cron (`apps/api/vercel.json`). Not a user route: no session, only
 * the `CRON_SECRET` bearer token; hidden from the public API docs.
 */
@ApiExcludeController()
@ApiBearerAuth()
@Public()
@UseGuards(CronSecretGuard)
@Controller('internal/cron')
export class DailyCronController {
  constructor(private readonly cron: DailyCronService) {}

  /**
   * @throws InternalServerErrorException 500 when any step failed (the others still ran), so the
   *   failure shows in the cron's status in the Vercel dashboard.
   */
  @Get('daily')
  @Header('Cache-Control', 'no-store')
  async daily(): Promise<DailyCronReport> {
    const report = await this.cron.run();
    if (report.failedSteps.length > 0) {
      throw new InternalServerErrorException('Some daily steps failed');
    }
    return report;
  }
}
