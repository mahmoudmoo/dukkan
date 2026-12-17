import {
  assertEmbeddings,
  EMBEDDING_DIMENSIONS,
  EmbeddingError,
  type EmbeddingKind,
  type EmbedOptions,
  EmbeddingProvider,
  l2Normalize,
} from './embedding-provider';

/** Gemini API base URL; the key travels in a header, never in the URL (it would reach logs). */
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
/** The API takes at most 100 texts per batchEmbedContents call. */
export const GEMINI_MAX_BATCH = 100;
export const GEMINI_TIMEOUT_MS = 10_000;
/** Retries after the first attempt, for 429, 5xx, timeouts and network errors. */
export const GEMINI_MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 500;
export const GEMINI_MIN_RELEVANT_SIMILARITY = 0.6;

const TASK_TYPE: Record<EmbeddingKind, string> = {
  document: 'RETRIEVAL_DOCUMENT',
  query: 'RETRIEVAL_QUERY',
};

/** What the provider needs from the outside world, so tests replace all of it. */
export interface GeminiDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  /** In [0, 1): spreads retries of parallel calls apart (jitter). */
  random: () => number;
}

const defaultDeps: GeminiDeps = {
  fetch: (input, init) => fetch(input, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

interface BatchEmbedResponse {
  embeddings?: { values?: unknown }[];
}

/** One of `count` vectors read from a response body, or a bad-response error. */
function vectorsOf(body: unknown, count: number): number[][] {
  const embeddings = (body as BatchEmbedResponse | null)?.embeddings;
  if (!Array.isArray(embeddings) || embeddings.length !== count) {
    throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
  }
  return embeddings.map(({ values }) => {
    if (!Array.isArray(values) || !values.every((value) => typeof value === 'number')) {
      throw new EmbeddingError('EMBEDDING_BAD_RESPONSE');
    }
    return values;
  });
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof EmbeddingError &&
    (error.code === 'EMBEDDING_RATE_LIMITED' ||
      error.code === 'EMBEDDING_UPSTREAM_ERROR' ||
      error.code === 'EMBEDDING_TIMEOUT')
  );
}

/**
 * gemini-embedding-001 through the REST API: batches of at most 100 texts, 768 dimensions,
 * the retrieval task type for documents or queries, a 10 s timeout per call and up to 3 retries
 * with exponential backoff and jitter on 429, 5xx and timeouts. Gemini only normalises its full
 * 3072-dimension output, so every vector is L2-normalised here.
 */
export class GeminiEmbeddingProvider extends EmbeddingProvider {
  readonly model = GEMINI_EMBEDDING_MODEL;
  /**
   * gemini-embedding-001 scores even unrelated retrieval pairs around 0.5, so the floor sits
   * above that. A starting value: `search:eval` against the real catalog is how it is tuned.
   */
  readonly minRelevantSimilarity = GEMINI_MIN_RELEVANT_SIMILARITY;

  constructor(
    private readonly apiKey: string | undefined,
    private readonly deps: GeminiDeps = defaultDeps,
  ) {
    super();
  }

  async embed(
    texts: readonly string[],
    kind: EmbeddingKind,
    options: EmbedOptions = {},
  ): Promise<number[][]> {
    if (this.apiKey === undefined) {
      throw new EmbeddingError('EMBEDDING_DISABLED');
    }
    const { signal } = options;
    const vectors: number[][] = [];
    for (let start = 0; start < texts.length; start += GEMINI_MAX_BATCH) {
      const batch = texts.slice(start, start + GEMINI_MAX_BATCH);
      vectors.push(
        ...(await this.withRetries(
          () => this.call(this.apiKey ?? '', batch, kind, signal),
          signal,
        )),
      );
    }
    const normalised = vectors.map(l2Normalize);
    assertEmbeddings(normalised, texts.length);
    return normalised;
  }

  private async withRetries(
    attempt: () => Promise<number[][]>,
    signal: AbortSignal | undefined,
  ): Promise<number[][]> {
    for (let retry = 0; ; retry += 1) {
      try {
        return await attempt();
      } catch (error) {
        if (signal?.aborted === true) {
          // The caller gave up: no retry, whatever the error was.
          throw new EmbeddingError('EMBEDDING_TIMEOUT');
        }
        if (retry >= GEMINI_MAX_RETRIES || !isRetryable(error)) {
          throw error;
        }
        const ceiling = BACKOFF_BASE_MS * 2 ** retry;
        // "Equal jitter": at least half the backoff, so a retry never fires immediately.
        await this.deps.sleep(Math.round(ceiling / 2 + this.deps.random() * (ceiling / 2)));
      }
    }
  }

  private async call(
    apiKey: string,
    texts: string[],
    kind: EmbeddingKind,
    signal: AbortSignal | undefined,
  ): Promise<number[][]> {
    const timeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
    const model = `models/${GEMINI_EMBEDDING_MODEL}`;
    let response: Response;
    try {
      response = await this.deps.fetch(`${GEMINI_API_BASE}/${model}:batchEmbedContents`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model,
            content: { parts: [{ text }] },
            // eslint-disable-next-line security/detect-object-injection -- kind is a closed union
            taskType: TASK_TYPE[kind],
            outputDimensionality: EMBEDDING_DIMENSIONS,
          })),
        }),
        signal: signal === undefined ? timeout : AbortSignal.any([timeout, signal]),
      });
    } catch {
      // Timeout (AbortSignal) or a network failure: both are worth another try.
      throw new EmbeddingError('EMBEDDING_TIMEOUT');
    }
    if (response.status === 429) {
      throw new EmbeddingError('EMBEDDING_RATE_LIMITED', 429);
    }
    if (response.status >= 500) {
      throw new EmbeddingError('EMBEDDING_UPSTREAM_ERROR', response.status);
    }
    if (!response.ok) {
      // 400 (bad request), 401/403 (key invalid or not allowed): retrying would not help.
      throw new EmbeddingError('EMBEDDING_REJECTED', response.status);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new EmbeddingError('EMBEDDING_BAD_RESPONSE', response.status);
    }
    return vectorsOf(body, texts.length);
  }
}
