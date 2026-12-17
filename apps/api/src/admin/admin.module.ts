import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { AdminOverviewController } from './admin-overview.controller';
import { AdminOverviewRepository } from './admin-overview.repository';
import { AdminOverviewService } from './admin-overview.service';

@Module({
  controllers: [AdminOverviewController],
  providers: [AdminOverviewService, AdminOverviewRepository, Clock],
})
export class AdminModule {}
