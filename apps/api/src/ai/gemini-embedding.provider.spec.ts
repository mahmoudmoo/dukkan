import { EMBEDDING_DIMENSIONS } from './embedding-provider';
import {
  GEMINI_API_BASE,
  GEMINI_EMBEDDING_MODEL,
  GEMINI_MAX_BATCH,
  GEMINI_MAX_RETRIES,
  type GeminiDeps,
  GeminiEmbeddingProvider,
} from './gemini-embedding.provider';

const KEY = 'test-gemini-key-not-real';

/** A raw (not normalised) Gemini vector: every value 2, so its length is 2·√768. */
const rawVector = (length = EMBEDDING_DIMENSIONS) => new Array<number>(length).fill(2);

function ok(count: number, length = EMBEDDING_DIMENSIONS): Response {
  return Response.json({
    embeddings: Array.from({ length: count }, () => ({ values: rawVector(length) })),
  });
}

const status = (code: number) => new Response('{"error":{"message":"details"}}', { status: code });

interface SentRequest {
  url: string;
  headers: Record<string, string>;
  body: {
    requests: {
      model: string;
      content: { parts: { text: string }[] };
      taskType: string;
      outputDimensionality: number;
    }[];
  };
}

function makeProvider(...responses: (Response | Error)[]) {
  const sent: SentRequest[] = [];
  const fetch = jest.fn((input: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as SentRequest['body'];
    sent.push({ url: input, headers: init.headers as Record<string, string>, body });
    const next = responses.shift();
    if (next instanceof Error) {
      return Promise.reject(next);
    }
    return Promise.resolve(next ?? ok(body.requests.length));
  });
  const deps: GeminiDeps = {
    fetch: fetch as unknown as typeof globalThis.fetch,
    sleep: jest.fn().mockResolvedValue(undefined),
    random: () => 0.5,
  };
  return { provider: new GeminiEmbeddingProvider(KEY, deps), fetch, sent, deps };
}

describe('GeminiEmbeddingProvider', () => {
  it('asks gemini-embedding-001 for 768 dimensions with the retrieval task type', async () => {
    const { provider, sent } = makeProvider();

    await provider.embed(['coffee grinder'], 'document');
    await provider.embed(['مطحنة'], 'query');

    expect(sent[0]?.url).toBe(
      `${GEMINI_API_BASE}/models/${GEMINI_EMBEDDING_MODEL}:batchEmbedContents`,
    );
    expect(sent[0]?.body.requests).toEqual([
      {
        model: 'models/gemini-embedding-001',
        content: { parts: [{ text: 'coffee grinder' }] },
        taskType: 'RETRIEVAL_DOCUMENT',
        outputDimensionality: 768,
      },
    ]);
    expect(sent[1]?.body.requests[0]?.taskType).toBe('RETRIEVAL_QUERY');
  });

  it('sends the key in a header, never in the URL', async () => {
    const { provider, sent } = makeProvider();

    await provider.embed(['x'], 'document');

    expect(sent[0]?.headers['x-goog-api-key']).toBe(KEY);
    expect(sent[0]?.url).not.toContain(KEY);
  });

  it('returns L2-normalised vectors', async () => {
    const { provider } = makeProvider();

    const [vector] = await provider.embed(['x'], 'document');

    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(Math.hypot(...(vector ?? []))).toBeCloseTo(1);
  });

  it('sends at most 100 texts per call and keeps the order', async () => {
    const { provider, sent } = makeProvider();
    const texts = Array.from({ length: 250 }, (_, index) => `text ${index}`);

    const vectors = await provider.embed(texts, 'document');

    expect(sent.map(({ body }) => body.requests.length)).toEqual([GEMINI_MAX_BATCH, 100, 50]);
    expect(sent[2]?.body.requests[0]?.content.parts[0]?.text).toBe('text 200');
    expect(vectors).toHaveLength(250);
  });

  it('retries a 429 after a jittered backoff, then succeeds', async () => {
    const { provider, fetch, deps } = makeProvider(status(429), ok(1));

    await expect(provider.embed(['x'], 'document')).resolves.toHaveLength(1);

    expect(fetch).toHaveBeenCalledTimes(2);
    // First backoff: between half and all of 500 ms (random 0.5 → 375 ms).
    expect(deps.sleep).toHaveBeenCalledWith(375);
  });

  it('backs off exponentially and gives up after 3 retries on 5xx', async () => {
    const { provider, fetch, deps } = makeProvider(
      status(503),
      status(500),
      status(502),
      status(503),
    );

    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_UPSTREAM_ERROR',
      status: 503,
    });

    expect(fetch).toHaveBeenCalledTimes(GEMINI_MAX_RETRIES + 1);
    expect((deps.sleep as jest.Mock).mock.calls.map(([ms]: [number]) => ms)).toEqual([
      375, 750, 1500,
    ]);
  });

  it('retries a timeout or network failure', async () => {
    const { provider, fetch } = makeProvider(new TypeError('fetch failed'), ok(1));

    await expect(provider.embed(['x'], 'document')).resolves.toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('passes the caller signal to the request, combined with its own timeout', async () => {
    const { provider, fetch } = makeProvider();
    const controller = new AbortController();

    await provider.embed(['x'], 'query', { signal: controller.signal });
    const init = fetch.mock.calls[0]?.[1];
    controller.abort();

    expect(init?.signal?.aborted).toBe(true);
  });

  it('stops retrying once the caller has given up', async () => {
    const controller = new AbortController();
    const { provider, fetch } = makeProvider(status(503), ok(1));
    fetch.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve(status(503));
    });

    await expect(
      provider.embed(['x'], 'query', { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'EMBEDDING_TIMEOUT' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry a rejected request (bad request or bad key)', async () => {
    const { provider, fetch } = makeProvider(status(403));

    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_REJECTED',
      status: 403,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never puts the key or the provider answer in its errors', async () => {
    const { provider } = makeProvider(status(401));

    const error = await provider.embed(['x'], 'document').catch((caught: unknown) => caught);

    expect((error as Error).message).not.toContain(KEY);
    expect((error as Error).message).not.toContain('details');
  });

  it('refuses a vector of the wrong dimension', async () => {
    const { provider } = makeProvider(ok(1, 3072));

    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_DIMENSION_MISMATCH',
    });
  });

  it.each([
    ['a body that is not JSON', new Response('not json', { status: 200 })],
    ['a missing embedding', Response.json({ embeddings: [] })],
    ['values that are not numbers', Response.json({ embeddings: [{ values: ['a'] }] })],
    ['no body at all', Response.json(null)],
  ])('refuses %s', async (_case, response) => {
    const { provider } = makeProvider(response);

    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_BAD_RESPONSE',
    });
  });

  it('is disabled without a key and never calls out', async () => {
    const fetch = jest.fn();
    const provider = new GeminiEmbeddingProvider(undefined, {
      fetch,
      sleep: jest.fn(),
      random: Math.random,
    });

    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_DISABLED',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses the global fetch and a real timer by default', async () => {
    const realFetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(ok(1));

    await expect(new GeminiEmbeddingProvider(KEY).embed(['x'], 'query')).resolves.toHaveLength(1);
    expect(realFetch).toHaveBeenCalledTimes(1);
    realFetch.mockRestore();
  });
});
