import { NotFoundException } from '@nestjs/common';

import { MemoryCacheStore } from '../cache/cache-store';
import { CatalogCache } from '../cache/catalog-cache';
import { CACHED_PRODUCT_PAGES, CatalogService, productsField } from './catalog.service';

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
  const cache = new CatalogCache(new MemoryCacheStore());
  const service = new CatalogService(repository as unknown as CatalogRepository, cache);
  return { service, repository, cache };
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

describe('CatalogService cache', () => {
  const firstPage = { sort: 'featured', page: 1, pageSize: 24 } as const;

  it('answers a repeated read from the cache, not the database', async () => {
    const { service, repository } = makeService();

    const first = await service.products(firstPage);
    const second = await service.products(firstPage);
    await service.categories();
    await service.categories();

    expect(second).toEqual(first);
    expect(repository.listActiveProducts).toHaveBeenCalledTimes(1);
    expect(repository.listCategories).toHaveBeenCalledTimes(1);
  });

  it('keeps different lists apart', async () => {
    const { service, repository } = makeService();

    await service.products(firstPage);
    await service.products({ ...firstPage, page: 2 });
    await service.products({ ...firstPage, category: 'sports' });

    expect(repository.listActiveProducts).toHaveBeenCalledTimes(3);
  });

  it('reads the database again after an invalidation', async () => {
    const { service, repository, cache } = makeService();

    await service.products(firstPage);
    await cache.invalidate();
    await service.products(firstPage);

    expect(repository.listActiveProducts).toHaveBeenCalledTimes(2);
  });

  it('does not cache deep pages', async () => {
    const { service, repository } = makeService();
    const deep = { ...firstPage, page: CACHED_PRODUCT_PAGES + 1 };

    await service.products(deep);
    await service.products(deep);

    expect(repository.listActiveProducts).toHaveBeenCalledTimes(2);
  });

  it('does not cache a missing product, so it shows as soon as it is added', async () => {
    const found = {
      ...record,
      descriptionAr: 'وصف',
      descriptionEn: 'Description',
      categoryNameAr: 'رياضة',
      categoryNameEn: 'Sports',
    };
    const findActiveProductBySlug = jest.fn().mockResolvedValueOnce(null).mockResolvedValue(found);
    const { service } = makeService({ findActiveProductBySlug });

    await expect(service.product('yoga-mat')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.product('yoga-mat')).resolves.toMatchObject({ slug: 'yoga-mat' });
    await service.product('yoga-mat');

    expect(findActiveProductBySlug).toHaveBeenCalledTimes(2);
  });

  it('names a product list by every query value, in a fixed order', () => {
    expect(productsField({ sort: 'price_asc', page: 2, pageSize: 12, category: 'home' })).toBe(
      'products:category=home&maxPrice=&sort=price_asc&page=2&pageSize=12',
    );
    expect(productsField({ ...firstPage, maxPrice: 500 })).toBe(
      'products:category=&maxPrice=500&sort=featured&page=1&pageSize=24',
    );
  });
});
