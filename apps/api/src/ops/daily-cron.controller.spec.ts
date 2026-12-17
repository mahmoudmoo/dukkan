import { InternalServerErrorException } from '@nestjs/common';

import { DailyCronController } from './daily-cron.controller';

import type { DailyCronReport, DailyCronService } from './daily-cron.service';

const report: DailyCronReport = {
  expiredActions: 1,
  deletedGuestCarts: 0,
  deletedConversations: 0,
  embeddingsRetried: 0,
  embeddingsIndexed: 0,
  embeddingsFailed: 0,
  deletedSearchLogs: 0,
  failedSteps: [],
};

describe('DailyCronController (unit)', () => {
  it('returns the report when every step succeeded', async () => {
    const run = jest.fn().mockResolvedValue(report);
    const controller = new DailyCronController({ run } as unknown as DailyCronService);

    await expect(controller.daily()).resolves.toEqual(report);
  });

  it('answers 500 when a step failed, so the cron shows as failed', async () => {
    const run = jest.fn().mockResolvedValue({ ...report, failedSteps: ['deleteOldSearchLogs'] });
    const controller = new DailyCronController({ run } as unknown as DailyCronService);

    await expect(controller.daily()).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
