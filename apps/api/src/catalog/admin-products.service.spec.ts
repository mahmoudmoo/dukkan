import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';

import { ErrorCode, type ProductCreateInput } from '@dukkan/shared';

import { type CatalogCache } from '../cache/catalog-cache';
import { AdminProductsService } from './admin-products.service';
import {
  type AdminProductRecord,
  type CatalogRepository,
  SlugTakenError,
} from './catalog.repository';

const stored: AdminProductRecord = {
  id: 'p1',
  slug: 'wireless-earbuds',
  nameAr: 'سماعة لاسلكية',
  nameEn: 'Wireless Earbuds',
  descriptionAr: 'صوت نقي',
  descriptionEn: 'Clear sound',
  categoryId: 'cat-electronics',
  categoryKey: 'electronics',
  priceEgp: 1299,
  compareAtPriceEgp: 1599,
  stock: 12,
  imageUrl: '/seed/earbuds.jpg',
  active: true,
  embeddingStatus: 'PENDING',
  createdAt: new Date('2026-12-01T10:00:00.000Z'),
  updatedAt: new Date('2026-12-01T10:00:00.000Z'),
};

const input: ProductCreateInput = {
  nameAr: 'سماعة لاسلكية',
  nameEn: 'Wireless Earbuds',
  descriptionAr: 'صوت نقي',
  descriptionEn: 'Clear sound',
  categoryKey: 'electronics',
  priceEgp: 1299,
  compareAtPriceEgp: 1599,
  stock: 12,
  imageUrl: '/seed/earbuds.jpg',
  active: true,
};

function makeService(overrides: Partial<Record<keyof CatalogRepository, jest.Mock>> = {}) {
  const repository = {
    listAllProducts: jest.fn().mockResolvedValue({ items: [stored], total: 41 }),
    findCategoryIdByKey: jest.fn().mockResolvedValue({ id: 'cat-electronics' }),
    slugsStartingWith: jest.fn().mockResolvedValue(new Set<string>()),
    createProduct: jest.fn().mockResolvedValue(stored),
    findProductById: jest.fn().mockResolvedValue(stored),
    updateProduct: jest
      .fn()
      .mockImplementation((_id: string, data: Partial<AdminProductRecord>) =>
        Promise.resolve({ ...stored, ...data }),
      ),
    ...overrides,
  };
  const indexer = {
    productChanged: jest.fn().mockResolvedValue(undefined),
    reindexStale: jest.fn().mockResolvedValue(3),
  };
  const cache = { invalidate: jest.fn().mockResolvedValue(undefined) };
  const service = new AdminProductsService(
    repository as unknown as CatalogRepository,
    indexer,
    cache as unknown as CatalogCache,
  );
  return { service, repository, indexer, cache };
}

async function errorOf(promise: Promise<unknown>): Promise<HttpException> {
  const error: unknown = await promise.catch((e: unknown) => e);
  if (!(error instanceof HttpException)) {
    throw new Error(`expected an HttpException, got ${String(error)}`);
  }
  return error;
}

describe('AdminProductsService.list', () => {
  it('pages 20 at a time, most recently edited first', async () => {
    const { service, repository } = makeService();

    const page = await service.list({ page: 2 });

    expect(repository.listAllProducts).toHaveBeenCalledWith(undefined, { offset: 20, limit: 20 });
    expect(page).toMatchObject({ page: 2, pageSize: 20, total: 41, totalPages: 3 });
    expect(page.items[0]).toMatchObject({ id: 'p1', embeddingStatus: 'PENDING' });
  });

  it('normalises the query for names and slugifies it for slugs', async () => {
    const { service, repository } = makeService();

    await service.list({ query: 'Wireless Earbuds', page: 1 });
    await service.list({ query: 'سمّاعة', page: 1 });

    expect(repository.listAllProducts).toHaveBeenNthCalledWith(
      1,
      { text: 'wireless earbuds', slug: 'wireless-earbuds' },
      expect.anything(),
    );
    expect(repository.listAllProducts).toHaveBeenNthCalledWith(
      2,
      { text: 'سماعه', slug: 'سماعه' },
      expect.anything(),
    );
  });

  it('ignores a query with nothing searchable in it', async () => {
    const { service, repository } = makeService();

    await service.list({ query: '  !!  ', page: 1 });

    expect(repository.listAllProducts).toHaveBeenCalledWith(undefined, expect.anything());
  });
});

describe('AdminProductsService.get', () => {
  it('answers the product with its category key and embedding status', async () => {
    const { service, repository } = makeService();

    await expect(service.get('p1')).resolves.toMatchObject({
      id: 'p1',
      categoryKey: 'electronics',
      embeddingStatus: 'PENDING',
      discountPercent: 19,
    });
    expect(repository.findProductById).toHaveBeenCalledWith('p1');
  });

  it('answers 404 NOT_FOUND for an unknown id', async () => {
    const { service } = makeService({ findProductById: jest.fn().mockResolvedValue(null) });

    const error = await errorOf(service.get('missing'));
    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ code: ErrorCode.NOT_FOUND });
  });
});

describe('AdminProductsService.create', () => {
  it('saves with a slug from the English name and searchText, then notifies the indexer', async () => {
    const { service, repository, indexer, cache } = makeService();

    const product = await service.create(input);
    expect(cache.invalidate).toHaveBeenCalledTimes(1);

    expect(repository.findCategoryIdByKey).toHaveBeenCalledWith('electronics');
    expect(repository.slugsStartingWith).toHaveBeenCalledWith('wireless-earbuds');
    expect(repository.createProduct).toHaveBeenCalledWith('wireless-earbuds', {
      nameAr: 'سماعة لاسلكية',
      nameEn: 'Wireless Earbuds',
      descriptionAr: 'صوت نقي',
      descriptionEn: 'Clear sound',
      categoryId: 'cat-electronics',
      priceEgp: 1299,
      compareAtPriceEgp: 1599,
      stock: 12,
      imageUrl: '/seed/earbuds.jpg',
      active: true,
      searchText: 'سماعه لاسلكيه wireless earbuds صوت نقي clear sound',
    });
    expect(indexer.productChanged).toHaveBeenCalledWith('p1');
    expect(product).toMatchObject({ id: 'p1', discountPercent: 19 });
  });

  it('picks the next free slug when the name is taken', async () => {
    const { service, repository } = makeService({
      slugsStartingWith: jest
        .fn()
        .mockResolvedValue(new Set(['wireless-earbuds', 'wireless-earbuds-2'])),
    });

    await service.create(input);

    expect(repository.createProduct).toHaveBeenCalledWith('wireless-earbuds-3', expect.anything());
  });

  it('retries with a fresh slug after losing a race for one', async () => {
    const createProduct = jest
      .fn()
      .mockRejectedValueOnce(new SlugTakenError())
      .mockResolvedValueOnce(stored);
    const slugsStartingWith = jest
      .fn()
      .mockResolvedValueOnce(new Set())
      .mockResolvedValueOnce(new Set(['wireless-earbuds']));
    const { service } = makeService({ createProduct, slugsStartingWith });

    await service.create(input);

    expect(createProduct.mock.calls.map(([slug]) => slug as string)).toEqual([
      'wireless-earbuds',
      'wireless-earbuds-2',
    ]);
  });

  it('answers 409 SLUG_TAKEN after three lost races, without indexing', async () => {
    const { service, repository, indexer } = makeService({
      createProduct: jest.fn().mockRejectedValue(new SlugTakenError()),
    });

    const error = await errorOf(service.create(input));

    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toMatchObject({ code: ErrorCode.SLUG_TAKEN });
    expect(repository.createProduct).toHaveBeenCalledTimes(3);
    expect(indexer.productChanged).not.toHaveBeenCalled();
  });

  it('rethrows other database errors', async () => {
    const failure = new Error('db down');
    const { service } = makeService({ createProduct: jest.fn().mockRejectedValue(failure) });

    await expect(service.create(input)).rejects.toBe(failure);
  });

  it('answers 400 for an unknown category, writing nothing', async () => {
    const { service, repository } = makeService({
      findCategoryIdByKey: jest.fn().mockResolvedValue(null),
    });

    const error = await errorOf(service.create({ ...input, categoryKey: 'toys' }));

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      details: [{ path: 'categoryKey', message: 'categoryUnknown' }],
    });
    expect(repository.createProduct).not.toHaveBeenCalled();
  });

  it('still answers the saved product when the indexer fails', async () => {
    const { service, indexer } = makeService();
    indexer.productChanged.mockRejectedValue(new Error('embedding API down'));

    await expect(service.create(input)).resolves.toMatchObject({ id: 'p1' });
  });
});

describe('AdminProductsService.update', () => {
  it('writes only the sent fields plus the rebuilt searchText, then notifies the indexer', async () => {
    const { service, repository, indexer, cache } = makeService();

    await service.update('p1', { stock: 0, nameEn: 'Earbuds Pro', compareAtPriceEgp: undefined });
    expect(cache.invalidate).toHaveBeenCalledTimes(1);

    expect(repository.updateProduct).toHaveBeenCalledWith('p1', {
      stock: 0,
      nameEn: 'Earbuds Pro',
      searchText: 'سماعه لاسلكيه earbuds pro صوت نقي clear sound',
    });
    expect(indexer.productChanged).toHaveBeenCalledWith('p1');
  });

  it('resolves a new category key to its id', async () => {
    const { service, repository } = makeService({
      findCategoryIdByKey: jest.fn().mockResolvedValue({ id: 'cat-home' }),
    });

    await service.update('p1', { categoryKey: 'home' });

    expect(repository.updateProduct).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ categoryId: 'cat-home' }),
    );
    const [, data] = repository.updateProduct.mock.calls[0] as [string, object];
    expect(data).not.toHaveProperty('categoryKey');
  });

  it('can remove the compare-at price', async () => {
    const { service, repository } = makeService();

    await service.update('p1', { compareAtPriceEgp: null });

    expect(repository.updateProduct).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ compareAtPriceEgp: null }),
    );
  });

  it.each([
    ['a price at or above the stored compare-at price', { priceEgp: 1599 }],
    ['a compare-at price at or below the stored price', { compareAtPriceEgp: 1299 }],
  ])('answers 400 for %s', async (_name, patch) => {
    const { service, repository } = makeService();

    const error = await errorOf(service.update('p1', patch));

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      details: [{ path: 'compareAtPriceEgp', message: 'compareAtMustExceedPrice' }],
    });
    expect(repository.updateProduct).not.toHaveBeenCalled();
  });

  it('accepts a new price below the stored compare-at price', async () => {
    const { service, repository } = makeService();

    await service.update('p1', { priceEgp: 999 });

    expect(repository.updateProduct).toHaveBeenCalled();
  });

  it('answers 404 for an unknown id', async () => {
    const { service } = makeService({ findProductById: jest.fn().mockResolvedValue(null) });

    await expect(service.update('missing', { stock: 1 })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 404 when the product disappears before the write', async () => {
    const { service, indexer, cache } = makeService({
      updateProduct: jest.fn().mockResolvedValue(null),
    });

    await expect(service.update('p1', { stock: 1 })).rejects.toBeInstanceOf(NotFoundException);
    expect(indexer.productChanged).not.toHaveBeenCalled();
    expect(cache.invalidate).not.toHaveBeenCalled();
  });

  it('answers 400 for an unknown category', async () => {
    const { service } = makeService({ findCategoryIdByKey: jest.fn().mockResolvedValue(null) });

    await expect(service.update('p1', { categoryKey: 'toys' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('AdminProductsService.reindex', () => {
  it('reindexes the stale products and reports how many were scheduled', async () => {
    const { service, indexer } = makeService();

    await expect(service.reindex()).resolves.toEqual({ queued: 3 });
    expect(indexer.reindexStale).toHaveBeenCalledTimes(1);
  });
});
