import { Injectable, Logger } from '@nestjs/common';

import type { SearchQuery, SearchResponse, SearchResult } from '@dukkan/shared';

import { EmbeddingError, EmbeddingProvider } from '../ai/embedding-provider';
import { toProductSummary } from '../catalog/product-mappers';
import { QueryVectorCache } from './query-vector-cache';
import { fuseRanks, matchPercentOf, type VectorHit } from './rank-fusion';
import { prepareQuery } from './search-query';
import { SearchRepository } from './search.repository';

import type { ActiveProductFilter, ProductSummaryRecord } from '../catalog/catalog.repository';

/** Each leg returns at most this many products before fusion. */
export const LEG_LIMIT = 50;
/** A query embedding slower than this is abandoned and search answers from keywords alone. */
export const QUERY_EMBEDDING_TIMEOUT_MS = 2_000;

/** The meaning leg's answer: its hits, or `null` when the query could not be embedded. */
type VectorLegResult = { rows: (ProductSummaryRecord & VectorHit)[] } | null;

/**
 * Hybrid search: the meaning leg (query embedding → nearest product vectors) and the keyword
 * leg (query words in the product text) run in parallel and are merged with Reciprocal Rank
 * Fusion. When the embedding provider fails or is slow, search still answers from the keyword
 * leg with `degraded: true`: Gemini being down never turns into a 500.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly repository: SearchRepository,
    private readonly embeddings: EmbeddingProvider,
    private readonly cache: QueryVectorCache,
  ) {}

  async search(query: SearchQuery): Promise<SearchResponse> {
    const started = performance.now();
    const prepared = prepareQuery(query.q);
    const filter: ActiveProductFilter = {
      categoryKey: query.category,
      maxPriceEgp: query.maxPrice,
    };
    const [vector, keyword] = await Promise.all([
      prepared.text === '' ? Promise.resolve({ rows: [] }) : this.vectorLeg(prepared.text, filter),
      this.repository.keywordLeg(prepared.terms, filter, LEG_LIMIT),
    ]);

    const vectorRows = vector?.rows ?? [];
    const records = new Map<string, ProductSummaryRecord>();
    for (const row of [...vectorRows, ...keyword]) {
      records.set(row.id, row);
    }
    const results: SearchResult[] = [];
    for (const hit of fuseRanks(
      vectorRows,
      keyword.map((row) => row.id),
    ).slice(0, query.limit)) {
      const record = records.get(hit.id);
      if (record) {
        results.push({
          product: toProductSummary(record),
          matchPercent: matchPercentOf(hit.similarity),
          matchedBy: hit.matchedBy,
        });
      }
    }
    return {
      query: query.q,
      results,
      tookMs: Math.round(performance.now() - started),
      degraded: vector === null,
    };
  }

  /** Nearest products that are relevant enough, or `null` when the embedding failed. */
  private async vectorLeg(text: string, filter: ActiveProductFilter): Promise<VectorLegResult> {
    let queryVector: number[];
    try {
      queryVector = await this.embedQuery(text);
    } catch (error) {
      const code = error instanceof EmbeddingError ? error.code : 'EMBEDDING_UNKNOWN_ERROR';
      const status = error instanceof EmbeddingError ? error.status : undefined;
      // Only the code: never the query (shopper text) or the provider's answer.
      this.logger.warn({ code, status }, 'Query embedding failed; keyword results only');
      return null;
    }
    const floor = this.embeddings.minRelevantSimilarity;
    const rows = await this.repository.vectorLeg(queryVector, filter, LEG_LIMIT);
    return { rows: rows.filter((row) => row.similarity >= floor) };
  }

  /** The query's vector, from the cache or the provider (given up after 2 s). */
  private async embedQuery(text: string): Promise<number[]> {
    const cached = this.cache.get(text);
    if (cached) {
      return cached;
    }
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new EmbeddingError('EMBEDDING_TIMEOUT'));
      }, QUERY_EMBEDDING_TIMEOUT_MS);
    });
    try {
      const [vector] = await Promise.race([
        this.embeddings.embed([text], 'query', { signal: controller.signal }),
        timeout,
      ]);
      if (vector === undefined) {
        throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
      }
      this.cache.set(text, vector);
      return vector;
    } finally {
      clearTimeout(timer);
    }
  }
}
