import { RECENT_ORDERS_COUNT } from '@dukkan/shared';

import { summaryRecord } from '../../test/fixtures/order-records';
import { Clock } from '../common/time/clock';
import { AdminOverviewService } from './admin-overview.service';

import type { AdminOverviewRepository, OverviewCounts } from './admin-overview.repository';

const counts: OverviewCounts = {
  salesTodayEgp: 4350,
  ordersToday: 3,
  ordersNew: 2,
  productsLowStock: 1,
  assistantMessagesToday: 12,
  searchesToday: 40,
};

function setup(now: string) {
  const repository = {
    counts: jest.fn().mockResolvedValue(counts),
    recentOrders: jest.fn().mockResolvedValue([summaryRecord()]),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(new Date(now));
  return {
    service: new AdminOverviewService(repository as unknown as AdminOverviewRepository, clock),
    repository,
  };
}

describe('AdminOverviewService (unit)', () => {
  it('counts the Cairo day that now falls in and adds the newest orders', async () => {
    const { service, repository } = setup('2026-12-17T10:00:00Z');

    const overview = await service.overview();

    expect(repository.counts).toHaveBeenCalledWith({
      start: new Date('2026-12-16T22:00:00Z'),
      end: new Date('2026-12-17T22:00:00Z'),
    });
    expect(repository.recentOrders).toHaveBeenCalledWith(RECENT_ORDERS_COUNT);
    expect(overview).toEqual({
      ...counts,
      recentOrders: [
        expect.objectContaining({ number: 'DK-1001', fullName: 'Mahmoud Ahmed', itemCount: 3 }),
      ],
    });
  });

  it('at 23:30 UTC already counts the next Cairo day', async () => {
    const { service, repository } = setup('2026-12-16T23:30:00Z');

    await service.overview();

    expect(repository.counts).toHaveBeenCalledWith({
      start: new Date('2026-12-16T22:00:00Z'),
      end: new Date('2026-12-17T22:00:00Z'),
    });
  });
});
