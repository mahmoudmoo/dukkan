import { GUARDS_METADATA } from '@nestjs/common/constants';
import { THROTTLER_LIMIT, THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';

import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { AdminProductsController, REINDEX_RATE_LIMIT } from './admin-products.controller';
import {
  AdminProductListQueryDto,
  ProductCreateDto,
  ProductIdParamsDto,
  ProductUpdateDto,
} from './dto/catalog.dto';

import type { AdminProductsService } from './admin-products.service';

function makeController() {
  const service = {
    list: jest.fn().mockResolvedValue({ items: [] }),
    get: jest.fn().mockResolvedValue({ id: 'p1' }),
    create: jest.fn().mockResolvedValue({ id: 'p1' }),
    update: jest.fn().mockResolvedValue({ id: 'p1' }),
    reindex: jest.fn().mockResolvedValue({ queued: 4 }),
  };
  return {
    controller: new AdminProductsController(service as unknown as AdminProductsService),
    service,
  };
}

describe('AdminProductsController', () => {
  it('lists with the validated query', async () => {
    const { controller, service } = makeController();

    await controller.list(Object.assign(new AdminProductListQueryDto(), { query: 'mat', page: 2 }));

    expect(service.list).toHaveBeenCalledWith({ query: 'mat', page: 2 });
  });

  it('reads the product named in the path', async () => {
    const { controller, service } = makeController();

    await expect(
      controller.get(Object.assign(new ProductIdParamsDto(), { id: 'p1' })),
    ).resolves.toEqual({ id: 'p1' });
    expect(service.get).toHaveBeenCalledWith('p1');
  });

  it('creates from the validated body', async () => {
    const { controller, service } = makeController();
    const body = Object.assign(new ProductCreateDto(), {
      nameAr: 'مات',
      nameEn: 'Mat',
      descriptionAr: 'وصف',
      descriptionEn: 'Description',
      categoryKey: 'sports',
      priceEgp: 450,
      compareAtPriceEgp: null,
      stock: 3,
      imageUrl: '/seed/mat.jpg',
      active: true,
    });

    await expect(controller.create(body)).resolves.toEqual({ id: 'p1' });
    expect(service.create).toHaveBeenCalledWith(body);
  });

  it('updates the product named in the path', async () => {
    const { controller, service } = makeController();

    await controller.update(
      Object.assign(new ProductIdParamsDto(), { id: 'p1' }),
      Object.assign(new ProductUpdateDto(), { stock: 0 }),
    );

    expect(service.update).toHaveBeenCalledWith('p1', expect.objectContaining({ stock: 0 }));
  });

  it('schedules a reindex and answers with how many products were queued', async () => {
    const { controller, service } = makeController();

    await expect(controller.reindex()).resolves.toEqual({ queued: 4 });
    expect(service.reindex).toHaveBeenCalledWith();
  });

  it('keeps reindex to admins, once a minute per admin', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminProductsController)).toEqual(['ADMIN']);
    const handler = Object.getOwnPropertyDescriptor(AdminProductsController.prototype, 'reindex')
      ?.value as object;
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([UserThrottlerGuard]);
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(1);
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(REINDEX_RATE_LIMIT.ttl);
  });
});
