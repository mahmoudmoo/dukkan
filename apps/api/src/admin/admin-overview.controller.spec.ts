import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AdminOverviewController } from './admin-overview.controller';

import type { AdminOverviewService } from './admin-overview.service';

describe('AdminOverviewController (unit)', () => {
  it("returns the service's overview", async () => {
    const overview = { ordersToday: 1 };
    const service = { overview: jest.fn().mockResolvedValue(overview) };
    const controller = new AdminOverviewController(service as unknown as AdminOverviewService);

    await expect(controller.overview()).resolves.toBe(overview);
  });

  it('is for admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminOverviewController)).toEqual(['ADMIN']);
  });
});
