import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AdminOrdersController } from './admin-orders.controller';
import {
  AdminOrderListQueryDto,
  OrderIdParamsDto,
  OrderListQueryDto,
  OrderStatusUpdateDto,
} from './dto/orders.dto';
import { OrdersController } from './orders.controller';

import type { OrdersService } from './orders.service';

function setup() {
  const service = {
    listMine: jest.fn().mockResolvedValue({ items: [] }),
    getMine: jest.fn().mockResolvedValue({ id: 'o1' }),
    listAll: jest.fn().mockResolvedValue({ items: [] }),
    getAny: jest.fn().mockResolvedValue({ id: 'o1', items: [] }),
    changeStatus: jest.fn().mockResolvedValue({ id: 'o1', status: 'SHIPPED' }),
  };
  const orders = service as unknown as OrdersService;
  return {
    mine: new OrdersController(orders),
    admin: new AdminOrdersController(orders),
    service,
  };
}

const user = { userId: 'u1', role: 'CUSTOMER' } as const;
const params = Object.assign(new OrderIdParamsDto(), { id: 'o1' });

describe('OrdersController (unit)', () => {
  it("lists and reads the signed-in shopper's own orders", async () => {
    const { mine, service } = setup();

    await mine.list(user, Object.assign(new OrderListQueryDto(), { page: 2 }));
    expect(service.listMine).toHaveBeenCalledWith('u1', { page: 2 });

    await expect(mine.get(user, params)).resolves.toEqual({ id: 'o1' });
    expect(service.getMine).toHaveBeenCalledWith('u1', 'o1');
  });

  it('is for customers only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, OrdersController)).toEqual(['CUSTOMER']);
  });
});

describe('AdminOrdersController (unit)', () => {
  it('lists with the validated query and moves an order', async () => {
    const { admin, service } = setup();

    await admin.list(Object.assign(new AdminOrderListQueryDto(), { status: 'NEW', page: 1 }));
    expect(service.listAll).toHaveBeenCalledWith({ status: 'NEW', page: 1 });

    await expect(
      admin.changeStatus(params, Object.assign(new OrderStatusUpdateDto(), { status: 'SHIPPED' })),
    ).resolves.toEqual({ id: 'o1', status: 'SHIPPED' });
    expect(service.changeStatus).toHaveBeenCalledWith('o1', 'SHIPPED');
  });

  it("reads any shopper's order with its lines", async () => {
    const { admin, service } = setup();

    await expect(admin.get(params)).resolves.toEqual({ id: 'o1', items: [] });
    expect(service.getAny).toHaveBeenCalledWith('o1');
  });

  it('is for admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminOrdersController)).toEqual(['ADMIN']);
  });
});
