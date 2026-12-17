import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AdminDemoController } from './admin-demo.controller';

import type { DemoResetService } from './demo-reset.service';

describe('AdminDemoController (unit)', () => {
  it('is ADMIN only on the whole class', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminDemoController)).toEqual(['ADMIN']);
  });

  it('returns the reset counts', async () => {
    const result = { productsRestored: 1, ordersDeleted: 2, sampleOrdersSeeded: 2 };
    const reset = jest.fn().mockResolvedValue(result);
    const controller = new AdminDemoController({ reset } as unknown as DemoResetService);

    await expect(controller.resetDemo()).resolves.toEqual(result);
  });
});
