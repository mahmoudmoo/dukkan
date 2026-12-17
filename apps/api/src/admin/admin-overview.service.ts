import { Injectable } from '@nestjs/common';

import { type AdminOverview, RECENT_ORDERS_COUNT } from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import { storeDayOf } from '../common/time/store-day';
import { toAdminOrderSummary } from '../orders/order-mappers';
import { AdminOverviewRepository } from './admin-overview.repository';

/**
 * How the store is doing today. "Today" is the store's calendar day in Africa/Cairo, so an order
 * at 23:30 UTC counts on the next Cairo day, as the owner sees it.
 */
@Injectable()
export class AdminOverviewService {
  constructor(
    private readonly repository: AdminOverviewRepository,
    private readonly clock: Clock,
  ) {}

  async overview(): Promise<AdminOverview> {
    const day = storeDayOf(this.clock.now());
    const [counts, recent] = await Promise.all([
      this.repository.counts(day),
      this.repository.recentOrders(RECENT_ORDERS_COUNT),
    ]);
    return { ...counts, recentOrders: recent.map(toAdminOrderSummary) };
  }
}
