/** Every vector Dukkan stores is 768 numbers long: the `vector(768)` column and its HNSW index. */
export const EMBEDDING_DIMENSIONS = 768;

/**
 * What a text is embedded for. Retrieval models embed a stored document and a search query
 * slightly differently, so the two land close when the document answers the query.
 */
export type EmbeddingKind = 'document' | 'query';

export interface EmbedOptions {
  /**
   * Stops the call (and any retry still to come) when it aborts. Search uses it to give up on a
   * query embedding after 2 s and answer from keywords alone.
   */
  signal?: AbortSignal | undefined;
}

/**
 * Why an embedding call failed, as a short machine code that is safe to log (it never carries
 * the API key, the request or the provider's error body).
 */
export type EmbeddingErrorCode =
  | 'EMBEDDING_DISABLED'
  | 'EMBEDDING_RATE_LIMITED'
  | 'EMBEDDING_UPSTREAM_ERROR'
  | 'EMBEDDING_REJECTED'
  | 'EMBEDDING_TIMEOUT'
  | 'EMBEDDING_BAD_RESPONSE'
  | 'EMBEDDING_DIMENSION_MISMATCH';

export class EmbeddingError extends Error {
  constructor(
    readonly code: EmbeddingErrorCode,
    /** The provider's HTTP status, when there was one. */
    readonly status?: number,
  ) {
    super(status === undefined ? code : `${code} (HTTP ${status})`);
    this.name = 'EmbeddingError';
  }
}

/**
 * Turns text into unit-length vectors for semantic search. An abstract class (not an interface)
 * so it can be the Nest injection token; ai.providers.ts picks Gemini or the fake from config.
 */
export abstract class EmbeddingProvider {
  /** Model id, part of the text hash: switching models re-embeds every product. */
  abstract readonly model: string;

  /**
   * Below this cosine similarity a product is not about the query, and search leaves it out of
   * the meaning results. It belongs to the model: every model spreads its scores differently.
   */
  abstract readonly minRelevantSimilarity: number;

  /**
   * One vector per text, in order, each {@link EMBEDDING_DIMENSIONS} long and L2-normalised.
   *
   * @throws EmbeddingError when the provider is not configured or the call fails
   * (`EMBEDDING_TIMEOUT` once `options.signal` aborts).
   */
  abstract embed(
    texts: readonly string[],
    kind: EmbeddingKind,
    options?: EmbedOptions,
  ): Promise<number[][]>;
}

/** Scales a vector to length 1 (cosine distance then equals 1 − dot product). Zero stays zero. */
export function l2Normalize(vector: readonly number[]): number[] {
  const length = Math.hypot(...vector);
  return length === 0 ? [...vector] : vector.map((value) => value / length);
}

/**
 * Checks a provider answer before anything is stored: one finite vector per text, each exactly
 * {@link EMBEDDING_DIMENSIONS} long (a wrong length would be refused by the column anyway).
 *
 * @throws EmbeddingError `EMBEDDING_DIMENSION_MISMATCH` or `EMBEDDING_BAD_RESPONSE`.
 */
export function assertEmbeddings(vectors: readonly (readonly number[])[], count: number): void {
  if (vectors.length !== count) {
    throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
  }
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new EmbeddingError('EMBEDDING_DIMENSION_MISMATCH');
    }
    if (!vector.every((value) => Number.isFinite(value))) {
      throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
    }
  }
}
