import { NotFoundException } from '@nestjs/common';

import { CatalogService } from './catalog.service';

import type { CatalogRepository, ProductSummaryRecord } from './catalog.repository';

const record: ProductSummaryRecord = {
  id: 'p1',
  slug: 'yoga-mat',
  nameAr: 'مات يوجا',
  nameEn: 'Yoga Mat',
  categoryKey: 'sports',
  priceEgp: 450,
  compareAtPriceEgp: null,
  imageUrl: '/seed/mat.jpg',
  stock: 0,
};

function makeService(overrides: Partial<Record<keyof CatalogRepository, jest.Mock>> = {}) {
  const repository = {
    listCategories: jest.fn().mockResolvedValue([]),
    listActiveProducts: jest.fn().mockResolvedValue([record]),
    countActiveProducts: jest.fn().mockResolvedValue(30),
    findActiveProductBySlug: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
  return { service: new CatalogService(repository as unknown as CatalogRepository), repository };
}

describe('CatalogService', () => {
  it('returns the categories from the repository', async () => {
    const categories = [{ key: 'sports', nameAr: 'رياضة', nameEn: 'Sports', productCount: 4 }];
    const { service } = makeService({ listCategories: jest.fn().mockResolvedValue(categories) });

    await expect(service.categories()).resolves.toBe(categories);
  });

  it('turns page and pageSize into an offset and maps filters', async () => {
    const { service, repository } = makeService();

    const page = await service.products({
      category: 'sports',
      maxPrice: 1000,
      sort: 'price_asc',
      page: 3,
      pageSize: 12,
    });

    const filter = { categoryKey: 'sports', maxPriceEgp: 1000 };
    expect(repository.listActiveProducts).toHaveBeenCalledWith(filter, 'price_asc', {
      offset: 24,
      limit: 12,
    });
    expect(repository.countActiveProducts).toHaveBeenCalledWith(filter);
    expect(page).toMatchObject({ page: 3, pageSize: 12, total: 30, totalPages: 3 });
    expect(page.items).toEqual([
      expect.objectContaining({ slug: 'yoga-mat', stockState: 'out_of_stock' }),
    ]);
  });

  it('passes no filter when none is given', async () => {
    const { service, repository } = makeService();

    await service.products({ sort: 'featured', page: 1, pageSize: 24 });

    expect(repository.countActiveProducts).toHaveBeenCalledWith({
      categoryKey: undefined,
      maxPriceEgp: undefined,
    });
  });

  it('answers 404 for an unknown or inactive slug', async () => {
    const { service } = makeService();

    await expect(service.product('hidden')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('maps a found product to the detail shape', async () => {
    const found = {
      ...record,
      descriptionAr: 'وصف',
      descriptionEn: 'Description',
      categoryNameAr: 'رياضة',
      categoryNameEn: 'Sports',
    };
    const { service } = makeService({
      findActiveProductBySlug: jest.fn().mockResolvedValue(found),
    });

    await expect(service.product('yoga-mat')).resolves.toMatchObject({
      slug: 'yoga-mat',
      category: { key: 'sports', nameEn: 'Sports' },
    });
  });
});
