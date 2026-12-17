import { Prisma } from '../generated/prisma/client';
import { SimilarProductsRepository } from './similar-products.repository';

import type { PrismaService } from '../database/prisma.service';

function setup(rows: unknown[] = []) {
  const $queryRaw = jest.fn().mockResolvedValue(rows);
  const repository = new SimilarProductsRepository({ $queryRaw } as unknown as PrismaService);
  return { repository, $queryRaw };
}

/** The SQL text and values of the n-th `$queryRaw` call (tagged template → Prisma.Sql). */
function sqlOf(queryRaw: jest.Mock, call = 0): Prisma.Sql {
  const [strings, ...values] = queryRaw.mock.calls.at(call) as [TemplateStringsArray, ...unknown[]];
  return Prisma.sql(strings, ...values);
}

describe('SimilarProductsRepository (unit)', () => {
  it('finds the active source product by a bound slug', async () => {
    const source = { id: 'p1', categoryKey: 'home', indexed: true };
    const { repository, $queryRaw } = setup([source]);

    await expect(repository.findSource('wool-blanket')).resolves.toEqual(source);

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('p."active" = true');
    expect(sql.values).toEqual(['wool-blanket']);
  });

  it('returns null when no active product has the slug', async () => {
    const { repository } = setup([]);

    await expect(repository.findSource('missing')).resolves.toBeNull();
  });

  it('orders active, indexed products by distance to the stored vector, without the source', async () => {
    const { repository, $queryRaw } = setup();

    await repository.nearestNeighbours('p1', 4);

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('p."active" = true');
    expect(sql.text).toContain(`p."embeddingStatus" = 'INDEXED'`);
    expect(sql.text).toContain('p."id" <>');
    expect(sql.text).toContain('<=> (SELECT s."embedding" FROM "Product" s');
    expect(sql.values).toEqual(['p1', 'p1', 4]);
  });

  it('falls back to the newest active products of the category, without the source', async () => {
    const { repository, $queryRaw } = setup();

    await repository.sameCategoryNewest('p1', 'home', 4);

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('p."active" = true');
    expect(sql.text).toContain('p."createdAt" DESC');
    expect(sql.values).toEqual(['home', 'p1', 4]);
  });
});
