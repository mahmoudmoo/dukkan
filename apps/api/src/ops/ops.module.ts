import { Module } from '@nestjs/common';

import { AiModule } from '../ai/ai.module';
import { Clock } from '../common/time/clock';
import { AdminDemoController } from './admin-demo.controller';
import { CronSecretGuard } from './cron-secret.guard';
import { DailyCronController } from './daily-cron.controller';
import { DailyCronRepository } from './daily-cron.repository';
import { DailyCronService } from './daily-cron.service';
import { DemoResetService } from './demo-reset.service';

/** Running the store: the daily cron (`/internal/cron/daily`) and the admin's demo reset. */
@Module({
  imports: [AiModule],
  controllers: [DailyCronController, AdminDemoController],
  providers: [DailyCronService, DailyCronRepository, CronSecretGuard, DemoResetService, Clock],
})
export class OpsModule {}
