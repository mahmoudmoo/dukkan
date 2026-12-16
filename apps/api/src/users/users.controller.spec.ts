import { UsersController } from './users.controller';

import type { UsersService } from './users.service';

describe('UsersController', () => {
  it('reads /me for the principal from the access token', async () => {
    const me = { id: 'u1', name: 'Mona', email: 'mona@dukkan.test', role: 'CUSTOMER' as const };
    const service = { me: jest.fn().mockResolvedValue(me) };
    const controller = new UsersController(service as unknown as UsersService);

    await expect(controller.me({ userId: 'u1', role: 'CUSTOMER' })).resolves.toBe(me);
    expect(service.me).toHaveBeenCalledWith({ userId: 'u1', role: 'CUSTOMER' });
  });
});
