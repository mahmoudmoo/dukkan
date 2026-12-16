import { CatalogController, PUBLIC_CACHE_CONTROL } from './catalog.controller';
import { ProductListQueryDto, ProductSlugParamsDto } from './dto/catalog.dto';

import type { CatalogService } from './catalog.service';

function makeController() {
  const service = {
    categories: jest.fn().mockResolvedValue([]),
    products: jest.fn().mockResolvedValue({ items: [] }),
    product: jest.fn().mockResolvedValue({ slug: 'yoga-mat' }),
  };
  return { controller: new CatalogController(service as unknown as CatalogService), service };
}

describe('CatalogController', () => {
  it('lists categories', async () => {
    const { controller, service } = makeController();

    await expect(controller.categories()).resolves.toEqual([]);
    expect(service.categories).toHaveBeenCalled();
  });

  it('passes the validated query to the service', async () => {
    const { controller, service } = makeController();
    const query = Object.assign(new ProductListQueryDto(), {
      sort: 'newest' as const,
      page: 1,
      pageSize: 24,
    });

    await controller.products(query);

    expect(service.products).toHaveBeenCalledWith(query);
  });

  it('reads one product by slug', async () => {
    const { controller, service } = makeController();

    await expect(
      controller.product(Object.assign(new ProductSlugParamsDto(), { slug: 'yoga-mat' })),
    ).resolves.toEqual({ slug: 'yoga-mat' });
    expect(service.product).toHaveBeenCalledWith('yoga-mat');
  });

  it('lets shared caches keep public reads for a minute', () => {
    expect(PUBLIC_CACHE_CONTROL).toBe('public, s-maxage=60, stale-while-revalidate=300');
  });
});
