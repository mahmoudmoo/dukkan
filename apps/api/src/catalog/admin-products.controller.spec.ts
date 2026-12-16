import { AdminProductsController } from './admin-products.controller';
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
    create: jest.fn().mockResolvedValue({ id: 'p1' }),
    update: jest.fn().mockResolvedValue({ id: 'p1' }),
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
});
