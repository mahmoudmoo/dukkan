import { BACKFILL_LIMIT, EmbeddingCliEnvSchema, runEmbeddingBackfill } from './embedding-backfill';

import type { IndexOutcome } from './embedding-product.indexer';

describe('runEmbeddingBackfill', () => {
  it('indexes every stale product once and counts the outcomes', async () => {
    const listStaleIds = jest.fn().mockResolvedValue(['a', 'b', 'c', 'd']);
    const outcomes = new Map<string, IndexOutcome>([
      ['a', 'indexed'],
      ['b', 'failed'],
      ['c', 'indexed'],
      ['d', 'unchanged'],
    ]);
    const indexProduct = jest.fn((id: string) => Promise.resolve(outcomes.get(id) ?? 'superseded'));

    const report = await runEmbeddingBackfill({ listStaleIds, indexProduct });

    expect(listStaleIds).toHaveBeenCalledWith(BACKFILL_LIMIT);
    expect(indexProduct.mock.calls).toEqual([['a'], ['b'], ['c'], ['d']]);
    expect(report).toEqual({ total: 4, indexed: 2, failed: 1, unchanged: 1, superseded: 0 });
  });

  it('reports zero when nothing is stale', async () => {
    const report = await runEmbeddingBackfill({
      listStaleIds: () => Promise.resolve([]),
      indexProduct: jest.fn(),
    });

    expect(report.total).toBe(0);
  });
});

describe('EmbeddingCliEnvSchema', () => {
  const DATABASE_URL = 'postgresql://user:pass@localhost:5432/dukkan';

  it('defaults to Gemini in production and the fake elsewhere', () => {
    expect(
      EmbeddingCliEnvSchema.parse({ NODE_ENV: 'production', DATABASE_URL }).EMBEDDING_PROVIDER,
    ).toBe('gemini');
    expect(EmbeddingCliEnvSchema.parse({ DATABASE_URL }).EMBEDDING_PROVIDER).toBe('fake');
  });

  it('refuses the fake in production and a missing database', () => {
    expect(() =>
      EmbeddingCliEnvSchema.parse({
        NODE_ENV: 'production',
        DATABASE_URL,
        EMBEDDING_PROVIDER: 'fake',
      }),
    ).toThrow(/EMBEDDING_PROVIDER/);
    expect(() => EmbeddingCliEnvSchema.parse({})).toThrow();
  });
});
