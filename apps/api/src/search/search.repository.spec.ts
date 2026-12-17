import { Prisma } from '../generated/prisma/client';
import { SearchRepository } from './search.repository';

import type { PrismaService } from '../database/prisma.service';

function setup() {
  const $queryRaw = jest.fn().mockResolvedValue([]);
  const repository = new SearchRepository({ $queryRaw } as unknown as PrismaService);
  return { repository, $queryRaw };
}

/** The SQL text and values of the n-th `$queryRaw` call (tagged template → Prisma.Sql). */
function sqlOf(queryRaw: jest.Mock, call = 0): Prisma.Sql {
  const [strings, ...values] = queryRaw.mock.calls.at(call) as [TemplateStringsArray, ...unknown[]];
  return Prisma.sql(strings, ...values);
}

describe('SearchRepository (unit)', () => {
  it('searches only active, indexed products by cosine distance, with bound filters', async () => {
    const { repository, $queryRaw } = setup();

    await repository.vectorLeg([0.5, 0.25], { categoryKey: 'home', maxPriceEgp: 900 }, 50);

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('p."active" = true');
    expect(sql.text).toContain(`p."embeddingStatus" = 'INDEXED'`);
    expect(sql.text).toContain('<=>');
    expect(sql.values).toEqual(['[0.5,0.25]', 'home', 900, '[0.5,0.25]', 50]);
  });

  it('matches each word by any of its spellings, as bound arrays', async () => {
    const { repository, $queryRaw } = setup();

    await repository.keywordLeg(
      [
        { word: 'للجيم', variants: ['للجيم', 'جيم'] },
        { word: 'mat', variants: ['mat'] },
      ],
      {},
      50,
    );

    const sql = sqlOf($queryRaw);
    expect(sql.text).toContain('count(DISTINCT t."term")');
    expect(sql.text).toContain('p."active" = true');
    expect(sql.values).toEqual([[0, 0, 1], ['للجيم', 'جيم', 'mat'], 50]);
  });

  it('does not query the database when there is no word to look for', async () => {
    const { repository, $queryRaw } = setup();

    await expect(repository.keywordLeg([], {}, 50)).resolves.toEqual([]);
    expect($queryRaw).not.toHaveBeenCalled();
  });
});
