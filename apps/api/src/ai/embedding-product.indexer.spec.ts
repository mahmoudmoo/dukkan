import { Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';

import { Clock } from '../common/time/clock';
import { EmbeddingProductIndexer, REINDEX_BATCH_LIMIT } from './embedding-product.indexer';
import { EMBEDDING_DIMENSIONS, EmbeddingError, EmbeddingProvider } from './embedding-provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { buildProductDocument, documentHash } from './product-document';

import type { IndexableProduct, ProductEmbeddingRepository } from './product-embedding.repository';

jest.mock('@vercel/functions', () => ({ waitUntil: jest.fn() }));

const NOW = new Date('2026-12-17T18:00:00.000Z');
const KEY = 'never-logged-gemini-key';

function product(overrides: Partial<IndexableProduct> = {}): IndexableProduct {
  return {
    id: 'p1',
    nameAr: 'مطحنة قهوة',
    nameEn: 'Coffee grinder',
    descriptionAr: 'وصف',
    descriptionEn: 'Description',
    categoryNameAr: 'المنزل',
    categoryNameEn: 'Home',
    updatedAt: new Date('2026-12-17T17:00:00.000Z'),
    embeddingTextHash: null,
    hasEmbedding: false,
    ...overrides,
  };
}

function makeIndexer(
  options: { found?: IndexableProduct | null; provider?: EmbeddingProvider } = {},
) {
  const repository = {
    findForIndexing: jest
      .fn()
      .mockResolvedValue(options.found === undefined ? product() : options.found),
    saveEmbedding: jest.fn().mockResolvedValue(true),
    markUnchanged: jest.fn().mockResolvedValue(true),
    markFailed: jest.fn().mockResolvedValue(true),
    listStaleIds: jest.fn().mockResolvedValue(['p1', 'p2']),
  };
  const provider = options.provider ?? new FakeEmbeddingProvider();
  const embed = jest.spyOn(provider, 'embed');
  const clock = new (class extends Clock {
    override now(): Date {
      return NOW;
    }
  })();
  const indexer = new EmbeddingProductIndexer(
    repository as unknown as ProductEmbeddingRepository,
    provider,
    clock,
  );
  return { indexer, repository, embed, provider };
}

/** A provider that answers every call with `answer` (a rejection when it is an Error). */
class ScriptedProvider extends EmbeddingProvider {
  readonly model = 'scripted';
  readonly minRelevantSimilarity = 0;

  constructor(private readonly answer: Error | number[][]) {
    super();
  }

  embed(): Promise<number[][]> {
    return this.answer instanceof Error
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer);
  }
}

const failingProvider = (error: Error) => new ScriptedProvider(error);

describe('EmbeddingProductIndexer.indexProduct', () => {
  it('embeds the bilingual document and stores the 768-dimension vector as INDEXED', async () => {
    const { indexer, repository, embed, provider } = makeIndexer();
    const text = buildProductDocument(product());

    await expect(indexer.indexProduct('p1')).resolves.toBe('indexed');

    expect(embed).toHaveBeenCalledWith([text], 'document');
    const [target, vector, hash, at] = repository.saveEmbedding.mock.calls[0] as [
      IndexableProduct,
      number[],
      string,
      Date,
    ];
    expect(target).toEqual(product());
    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(hash).toBe(documentHash(provider.model, text));
    expect(at).toBe(NOW);
  });

  it('skips the embedding call when the text has not changed since the stored vector', async () => {
    const model = new FakeEmbeddingProvider().model;
    const unchanged = product({
      hasEmbedding: true,
      embeddingTextHash: documentHash(model, buildProductDocument(product())),
    });
    const { indexer, repository, embed } = makeIndexer({ found: unchanged });

    await expect(indexer.indexProduct('p1')).resolves.toBe('unchanged');

    expect(embed).not.toHaveBeenCalled();
    expect(repository.markUnchanged).toHaveBeenCalledWith(unchanged);
    expect(repository.saveEmbedding).not.toHaveBeenCalled();
  });

  it('re-embeds when the hash matches but no vector is stored', async () => {
    const model = new FakeEmbeddingProvider().model;
    const noVector = product({
      embeddingTextHash: documentHash(model, buildProductDocument(product())),
    });
    const { indexer, embed } = makeIndexer({ found: noVector });

    await expect(indexer.indexProduct('p1')).resolves.toBe('indexed');
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it('re-embeds when the text changed', async () => {
    const stale = product({ hasEmbedding: true, embeddingTextHash: 'old-hash' });
    const { indexer, embed } = makeIndexer({ found: stale });

    await expect(indexer.indexProduct('p1')).resolves.toBe('indexed');
    expect(embed).toHaveBeenCalledTimes(1);
  });

  it('marks FAILED and logs only the error code when the provider fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { indexer, repository } = makeIndexer({
      provider: failingProvider(new EmbeddingError('EMBEDDING_RATE_LIMITED', 429)),
    });

    await expect(indexer.indexProduct('p1')).resolves.toBe('failed');

    expect(repository.markFailed).toHaveBeenCalledWith(product());
    expect(repository.saveEmbedding).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      { productId: 'p1', code: 'EMBEDDING_RATE_LIMITED', status: 429 },
      expect.any(String),
    );
    warn.mockRestore();
  });

  it('never logs an unexpected error message (it could carry the key)', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { indexer } = makeIndexer({ provider: failingProvider(new Error(`bad key ${KEY}`)) });

    await expect(indexer.indexProduct('p1')).resolves.toBe('failed');

    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'EMBEDDING_UNKNOWN_ERROR' }),
      expect.any(String),
    );
    warn.mockRestore();
  });

  it('marks FAILED when the provider answers no vector', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { indexer, repository } = makeIndexer({
      provider: new ScriptedProvider([]),
    });

    await expect(indexer.indexProduct('p1')).resolves.toBe('failed');
    expect(repository.markFailed).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reports superseded when the product is gone or was edited meanwhile', async () => {
    const gone = makeIndexer({ found: null });
    await expect(gone.indexer.indexProduct('p1')).resolves.toBe('superseded');

    const edited = makeIndexer();
    edited.repository.saveEmbedding.mockResolvedValue(false);
    await expect(edited.indexer.indexProduct('p1')).resolves.toBe('superseded');

    const model = new FakeEmbeddingProvider().model;
    const unchanged = makeIndexer({
      found: product({
        hasEmbedding: true,
        embeddingTextHash: documentHash(model, buildProductDocument(product())),
      }),
    });
    unchanged.repository.markUnchanged.mockResolvedValue(false);
    await expect(unchanged.indexer.indexProduct('p1')).resolves.toBe('superseded');
  });

  it('never throws when the database fails', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { indexer, repository } = makeIndexer();
    repository.findForIndexing.mockRejectedValue(new Error('connection lost'));

    await expect(indexer.indexProduct('p1')).resolves.toBe('failed');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('EmbeddingProductIndexer scheduling', () => {
  beforeEach(() => {
    (waitUntil as jest.Mock).mockClear();
  });

  it('answers productChanged at once and indexes after, kept alive with waitUntil', async () => {
    const { indexer, repository } = makeIndexer();

    await expect(indexer.productChanged('p1')).resolves.toBeUndefined();
    expect(waitUntil).toHaveBeenCalledWith(expect.any(Promise));

    await indexer.onIdle();
    expect(repository.saveEmbedding).toHaveBeenCalledTimes(1);
  });

  it('schedules every stale product on reindex and reports how many', async () => {
    const { indexer, repository } = makeIndexer();

    await expect(indexer.reindexStale()).resolves.toBe(2);
    expect(repository.listStaleIds).toHaveBeenCalledWith(REINDEX_BATCH_LIMIT);

    await indexer.onApplicationShutdown();
    expect(repository.findForIndexing.mock.calls).toEqual([['p1'], ['p2']]);
  });

  it('retries stale products now, up to the limit, and reports each outcome', async () => {
    const { indexer, repository } = makeIndexer();
    repository.findForIndexing.mockImplementation((id: string) =>
      Promise.resolve(id === 'p1' ? product() : null),
    );

    const report = await indexer.retryStale(7);

    expect(repository.listStaleIds).toHaveBeenCalledWith(7);
    expect(report).toEqual({ total: 2, indexed: 1, unchanged: 0, failed: 0, superseded: 1 });
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it('schedules nothing when no product is stale', async () => {
    const { indexer, repository } = makeIndexer();
    repository.listStaleIds.mockResolvedValue([]);

    await expect(indexer.reindexStale()).resolves.toBe(0);
    expect(waitUntil).not.toHaveBeenCalled();
  });
});
