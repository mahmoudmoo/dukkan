import { Logger } from '@nestjs/common';

import { SearchResponseSchema } from '@dukkan/shared';

import { EmbeddingError, type EmbedOptions, EmbeddingProvider } from '../ai/embedding-provider';
import { Clock } from '../common/time/clock';
import { QueryVectorCache } from './query-vector-cache';
import { LEG_LIMIT, QUERY_EMBEDDING_TIMEOUT_MS, SearchService } from './search.service';

import type { KeywordRow, SearchRepository, VectorRow } from './search.repository';

const card = (id: string) => ({
  id,
  slug: `product-${id}`,
  nameAr: `منتج ${id}`,
  nameEn: `Product ${id}`,
  categoryKey: 'sports',
  priceEgp: 100,
  compareAtPriceEgp: null,
  imageUrl: `/products/${id}.jpg`,
  stock: 10,
});
const vectorRow = (id: string, similarity: number): VectorRow => ({ ...card(id), similarity });
const keywordRow = (id: string, hits = 1): KeywordRow => ({ ...card(id), hits });

/** A provider whose answer each test sets: a vector, an error, or a promise left pending. */
class StubProvider extends EmbeddingProvider {
  readonly model = 'stub';
  readonly minRelevantSimilarity = 0.5;
  calls: { texts: readonly string[]; kind: string; options?: EmbedOptions | undefined }[] = [];
  answer: () => Promise<number[][]> = () => Promise.resolve([[1, 0]]);

  embed(texts: readonly string[], kind: 'document' | 'query', options?: EmbedOptions) {
    this.calls.push({ texts, kind, options });
    return this.answer();
  }
}

function setup() {
  const repository = {
    vectorLeg: jest.fn().mockResolvedValue([]),
    keywordLeg: jest.fn().mockResolvedValue([]),
  };
  const provider = new StubProvider();
  const cache = new QueryVectorCache(new Clock());
  const service = new SearchService(repository as unknown as SearchRepository, provider, cache);
  return { service, repository, provider, cache };
}

describe('SearchService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('runs both legs on the folded query with the filters and fuses them', async () => {
    const { service, repository, provider } = setup();
    repository.vectorLeg.mockResolvedValue([vectorRow('a', 0.9), vectorRow('b', 0.7)]);
    repository.keywordLeg.mockResolvedValue([keywordRow('b', 2), keywordRow('c')]);

    const response = await service.search({
      q: 'عايز حاجة للجيم',
      category: 'sports',
      maxPrice: 2000,
      limit: 12,
    });

    expect(provider.calls[0]).toMatchObject({ texts: ['للجيم'], kind: 'query' });
    const filter = { categoryKey: 'sports', maxPriceEgp: 2000 };
    expect(repository.vectorLeg).toHaveBeenCalledWith([1, 0], filter, LEG_LIMIT);
    expect(repository.keywordLeg).toHaveBeenCalledWith(
      [{ word: 'للجيم', variants: ['للجيم', 'جيم'] }],
      filter,
      LEG_LIMIT,
    );
    expect(response.query).toBe('عايز حاجة للجيم');
    expect(response.degraded).toBe(false);
    expect(
      response.results.map(({ product, matchedBy, matchPercent }) => [
        product.id,
        matchedBy,
        matchPercent,
      ]),
    ).toEqual([
      ['b', 'both', 70],
      ['a', 'meaning', 90],
      ['c', 'words', null],
    ]);
    expect(SearchResponseSchema.parse(response)).toEqual(response);
  });

  it('maps a result to the storefront card shape', async () => {
    const { service, repository } = setup();
    repository.keywordLeg.mockResolvedValue([{ ...keywordRow('a'), stock: 2 }]);

    const { results } = await service.search({ q: 'mat', limit: 12 });

    expect(results[0]?.product).toMatchObject({
      id: 'a',
      slug: 'product-a',
      stockState: 'low_stock',
      stockLeft: 2,
      discountPercent: null,
    });
  });

  it('leaves out meaning hits below the model floor', async () => {
    const { service, repository } = setup();
    repository.vectorLeg.mockResolvedValue([vectorRow('a', 0.8), vectorRow('b', 0.49)]);

    const { results } = await service.search({ q: 'gym', limit: 12 });

    expect(results.map((result) => result.product.id)).toEqual(['a']);
  });

  it('returns at most `limit` results', async () => {
    const { service, repository } = setup();
    repository.keywordLeg.mockResolvedValue(['a', 'b', 'c'].map((id) => keywordRow(id)));

    const { results } = await service.search({ q: 'mat', limit: 2 });

    expect(results.map((result) => result.product.id)).toEqual(['a', 'b']);
  });

  it('reports the time taken as a whole number of milliseconds', async () => {
    const { service } = setup();

    const { tookMs } = await service.search({ q: 'mat', limit: 12 });

    expect(Number.isInteger(tookMs)).toBe(true);
    expect(tookMs).toBeGreaterThanOrEqual(0);
  });

  it('answers from keywords alone, degraded, when the provider fails', async () => {
    const { service, repository, provider } = setup();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    provider.answer = () => Promise.reject(new EmbeddingError('EMBEDDING_UPSTREAM_ERROR', 503));
    repository.keywordLeg.mockResolvedValue([keywordRow('c')]);

    const response = await service.search({ q: 'coffee gift', limit: 12 });

    expect(response.degraded).toBe(true);
    expect(response.results.map((result) => result.matchedBy)).toEqual(['words']);
    expect(repository.vectorLeg).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      { code: 'EMBEDDING_UPSTREAM_ERROR', status: 503 },
      expect.any(String),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('coffee');
  });

  it('degrades on an unexpected provider error too', async () => {
    const { service, provider } = setup();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    provider.answer = () => Promise.reject(new Error('boom'));

    await expect(service.search({ q: 'mat', limit: 12 })).resolves.toMatchObject({
      degraded: true,
    });
    expect(warn).toHaveBeenCalledWith(
      { code: 'EMBEDDING_UNKNOWN_ERROR', status: undefined },
      expect.any(String),
    );
  });

  it('degrades when the provider answers with no vector', async () => {
    const { service, provider } = setup();
    provider.answer = () => Promise.resolve([]);

    await expect(service.search({ q: 'mat', limit: 12 })).resolves.toMatchObject({
      degraded: true,
    });
  });

  it('gives up on the embedding after 2 s and aborts the call', async () => {
    jest.useFakeTimers();
    const { service, repository, provider } = setup();
    provider.answer = () => new Promise<number[][]>(() => undefined);
    repository.keywordLeg.mockResolvedValue([keywordRow('c')]);

    const pending = service.search({ q: 'mat', limit: 12 });
    await jest.advanceTimersByTimeAsync(QUERY_EMBEDDING_TIMEOUT_MS - 1);
    expect(provider.calls[0]?.options?.signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    const response = await pending;

    expect(response.degraded).toBe(true);
    expect(response.results).toHaveLength(1);
    expect(provider.calls[0]?.options?.signal?.aborted).toBe(true);
  });

  it('reuses a cached query vector instead of calling the provider again', async () => {
    const { service, provider, repository } = setup();

    await service.search({ q: 'Yoga Mat', limit: 12 });
    await service.search({ q: 'yoga   mat!', limit: 12 });

    expect(provider.calls).toHaveLength(1);
    expect(repository.vectorLeg).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed embedding', async () => {
    const { service, provider, cache } = setup();
    provider.answer = () => Promise.reject(new EmbeddingError('EMBEDDING_RATE_LIMITED', 429));

    await service.search({ q: 'mat', limit: 12 });

    expect(cache.size).toBe(0);
  });

  it('skips the meaning leg, without degrading, when only stopwords are left', async () => {
    const { service, provider, repository } = setup();

    const response = await service.search({ q: 'something for a', limit: 12 });

    expect(provider.calls).toHaveLength(0);
    expect(repository.vectorLeg).not.toHaveBeenCalled();
    expect(repository.keywordLeg).toHaveBeenCalledWith([], {}, LEG_LIMIT);
    expect(response).toMatchObject({ results: [], degraded: false });
  });
});
