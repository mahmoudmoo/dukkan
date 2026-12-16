import { Prisma } from '../generated/prisma/client';
import { CatalogRepository, SlugTakenError } from './catalog.repository';

import type { PrismaService } from '../database/prisma.service';

const knownError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('db', { code, clientVersion: 'test' });

const row = {
  id: 'p1',
  slug: 'mat',
  nameAr: 'مات',
  nameEn: 'Mat',
  descriptionAr: 'وصف',
  descriptionEn: 'Description',
  categoryId: 'c1',
  priceEgp: 450,
  compareAtPriceEgp: null,
  stock: 3,
  imageUrl: '/seed/mat.jpg',
  active: true,
  embeddingStatus: 'PENDING',
  createdAt: new Date(0),
  updatedAt: new Date(0),
  category: { key: 'sports' },
};

function setup() {
  const category = {
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
  };
  const product = {
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue(row),
    update: jest.fn().mockResolvedValue(row),
  };
  const $queryRaw = jest.fn().mockResolvedValue([]);
  const $transaction = jest.fn((queries: Promise<unknown>[]) => Promise.all(queries));
  const prisma = { category, product, $queryRaw, $transaction };
  return {
    repository: new CatalogRepository(prisma as unknown as PrismaService),
    category,
    product,
    $queryRaw,
  };
}

/** The SQL text and values of the n-th `$queryRaw` call (tagged template → Prisma.Sql). */
function sqlOf(queryRaw: jest.Mock, call = 0): Prisma.Sql {
  const [strings, ...values] = queryRaw.mock.calls.at(call) as [TemplateStringsArray, ...unknown[]];
  return Prisma.sql(strings, ...values);
}

describe('CatalogRepository (unit)', () => {
  it('counts only active products per category', async () => {
    const { repository, category } = setup();
    category.findMany.mockResolvedValue([
      { key: 'sports', nameAr: 'رياضة', nameEn: 'Sports', _count: { products: 4 } },
    ]);

    await expect(repository.listCategories()).resolves.toEqual([
      { key: 'sports', nameAr: 'رياضة', nameEn: 'Sports', productCount: 4 },
    ]);
    expect(category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          _count: { select: { products: { where: { active: true } } } },
        }) as unknown,
      }),
    );
  });

  it('binds filters as parameters and always filters on active', async () => {
    const { repository, $queryRaw } = setup();

    await repository.listActiveProducts(
      { categoryKey: "sports' OR 1=1 --", maxPriceEgp: 1000 },
      'price_desc',
      { offset: 24, limit: 12 },
    );

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('p."active" = true');
    expect(sql.text).toContain('c."key" = $1');
    expect(sql.text).toContain('p."priceEgp" <= $2');
    expect(sql.text).toContain('ORDER BY p."priceEgp" DESC, p."id" ASC');
    expect(sql.text).not.toContain('OR 1=1');
    expect(sql.values).toEqual(["sports' OR 1=1 --", 1000, 12, 24]);
  });

  it.each([
    ['featured', '(p."stock" > 0) DESC, (p."compareAtPriceEgp" IS NOT NULL) DESC'],
    ['price_asc', 'p."priceEgp" ASC'],
    ['newest', 'p."createdAt" DESC'],
  ] as const)('orders %s products deterministically', async (sort, fragment) => {
    const { repository, $queryRaw } = setup();

    await repository.listActiveProducts({}, sort, { offset: 0, limit: 24 });

    const { text: sql } = sqlOf($queryRaw);
    expect(sql).toContain(`ORDER BY ${fragment}`);
    expect(sql).toMatch(/p\."id" ASC\s+LIMIT/);
    expect(sql).not.toContain('c."key" =');
  });

  it('counts with the same filter, and zero when the query returns no row', async () => {
    const { repository, $queryRaw } = setup();
    $queryRaw.mockResolvedValueOnce([{ total: 7 }]).mockResolvedValueOnce([]);

    await expect(repository.countActiveProducts({ categoryKey: 'home' })).resolves.toBe(7);
    await expect(repository.countActiveProducts({})).resolves.toBe(0);
    expect(sqlOf($queryRaw).text).toContain('c."key" = $1');
  });

  it('finds a product by slug among active ones only', async () => {
    const { repository, product } = setup();
    product.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      ...row,
      category: { key: 'sports', nameAr: 'رياضة', nameEn: 'Sports' },
    });

    await expect(repository.findActiveProductBySlug('hidden')).resolves.toBeNull();
    await expect(repository.findActiveProductBySlug('mat')).resolves.toMatchObject({
      categoryKey: 'sports',
      categoryNameAr: 'رياضة',
      categoryNameEn: 'Sports',
    });
    expect(product.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { slug: 'mat', active: true } }),
    );
  });

  it('lists every product, matching the search on searchText or slug', async () => {
    const { repository, product } = setup();
    product.findMany.mockResolvedValue([row]);
    product.count.mockResolvedValue(1);

    await expect(
      repository.listAllProducts({ text: 'mat', slug: 'mat' }, { offset: 0, limit: 20 }),
    ).resolves.toEqual({ items: [expect.objectContaining({ categoryKey: 'sports' })], total: 1 });
    expect(product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ searchText: { contains: 'mat' } }, { slug: { contains: 'mat' } }] },
        skip: 0,
        take: 20,
      }),
    );

    await repository.listAllProducts(undefined, { offset: 20, limit: 20 });
    expect(product.count).toHaveBeenLastCalledWith({ where: {} });
  });

  it('finds a product by id for admins', async () => {
    const { repository, product } = setup();
    product.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(row);

    await expect(repository.findProductById('nope')).resolves.toBeNull();
    await expect(repository.findProductById('p1')).resolves.toMatchObject({ id: 'p1' });
  });

  it('looks up a category id and taken slugs', async () => {
    const { repository, category, product } = setup();
    category.findUnique.mockResolvedValue({ id: 'c1' });
    product.findMany.mockResolvedValue([{ slug: 'mat' }, { slug: 'mat-2' }]);

    await expect(repository.findCategoryIdByKey('sports')).resolves.toEqual({ id: 'c1' });
    await expect(repository.slugsStartingWith('mat')).resolves.toEqual(new Set(['mat', 'mat-2']));
    expect(product.findMany).toHaveBeenCalledWith({
      where: { slug: { startsWith: 'mat' } },
      select: { slug: true },
    });
  });

  it('creates and updates as PENDING for the search index', async () => {
    const { repository, product } = setup();

    await repository.createProduct('mat', {} as never);
    await repository.updateProduct('p1', { stock: 2 });

    expect(product.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { slug: 'mat', embeddingStatus: 'PENDING' } }),
    );
    expect(product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: { stock: 2, embeddingStatus: 'PENDING' },
      }),
    );
  });

  it('maps a unique violation on create to SlugTakenError and rethrows anything else', async () => {
    const { repository, product } = setup();
    product.create.mockRejectedValueOnce(knownError('P2002'));
    const other = new Error('boom');
    product.create.mockRejectedValueOnce(other);

    await expect(repository.createProduct('mat', {} as never)).rejects.toBeInstanceOf(
      SlugTakenError,
    );
    await expect(repository.createProduct('mat', {} as never)).rejects.toBe(other);
  });

  it('answers null when updating an unknown id and rethrows anything else', async () => {
    const { repository, product } = setup();
    product.update.mockRejectedValueOnce(knownError('P2025'));
    const other = knownError('P2002');
    product.update.mockRejectedValueOnce(other);

    await expect(repository.updateProduct('nope', { stock: 1 })).resolves.toBeNull();
    await expect(repository.updateProduct('p1', { stock: 1 })).rejects.toBe(other);
  });
});
