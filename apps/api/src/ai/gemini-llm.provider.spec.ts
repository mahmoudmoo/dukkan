import { GEMINI_API_BASE, type GeminiDeps } from './gemini-embedding.provider';
import {
  fromGeminiResponse,
  GEMINI_CHAT_MAX_RETRIES,
  GEMINI_CHAT_MODEL,
  GEMINI_CHAT_THINKING_HEADROOM_TOKENS,
  GeminiLlmProvider,
  toGeminiContents,
} from './gemini-llm.provider';
import { LlmError, type LlmRequest } from './llm-provider';

const KEY = 'test-gemini-key-not-real';

const REQUEST: LlmRequest = {
  system: 'You are a shop assistant.',
  messages: [{ role: 'user', text: 'running shoes' }],
  tools: [
    {
      name: 'search_products',
      description: 'Search',
      parameters: { type: 'object', properties: { query: { type: 'string' } } },
    },
  ],
  temperature: 0.3,
  maxOutputTokens: 600,
};

const answer = (parts: unknown[]) => Response.json({ candidates: [{ content: { parts } }] });
const status = (code: number) => new Response('{"error":{"message":"details"}}', { status: code });

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function makeProvider(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  const fetch = jest.fn((input: string, init: RequestInit) => {
    sent.push({
      url: input,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string) as Record<string, unknown>,
    });
    const next = responses.shift();
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next ?? answer([{ text: 'ok' }]));
  });
  const deps: GeminiDeps = {
    fetch: fetch as unknown as typeof globalThis.fetch,
    sleep: jest.fn().mockResolvedValue(undefined),
    random: () => 0.5,
  };
  return { provider: new GeminiLlmProvider(KEY, deps), fetch, sent, deps };
}

describe('GeminiLlmProvider', () => {
  it('calls generateContent on gemini-3.8-flash with low thinking and room for it', async () => {
    const { provider, sent } = makeProvider();

    await provider.generate(REQUEST);

    expect(GEMINI_CHAT_MODEL).toBe('gemini-3.8-flash');
    expect(sent[0]?.url).toBe(`${GEMINI_API_BASE}/models/${GEMINI_CHAT_MODEL}:generateContent`);
    expect(sent[0]?.body).toEqual({
      systemInstruction: { parts: [{ text: 'You are a shop assistant.' }] },
      contents: [{ role: 'user', parts: [{ text: 'running shoes' }] }],
      tools: [{ functionDeclarations: REQUEST.tools }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
      generationConfig: {
        maxOutputTokens: 600 + GEMINI_CHAT_THINKING_HEADROOM_TOKENS,
        thinkingConfig: { thinkingLevel: 'low' },
      },
    });
  });

  it('sends the key in a header, never in the URL', async () => {
    const { provider, sent } = makeProvider();

    await provider.generate(REQUEST);

    expect(sent[0]?.headers['x-goog-api-key']).toBe(KEY);
    expect(sent[0]?.url).not.toContain(KEY);
  });

  it('reads text and function calls from the answer, keeping the raw parts', async () => {
    const parts = [
      { text: 'Let me look. ' },
      { functionCall: { name: 'search_products', args: { query: 'shoes' } } },
      { thoughtSignature: 'sig' },
    ];
    const { provider } = makeProvider(answer(parts));

    await expect(provider.generate(REQUEST)).resolves.toEqual({
      text: 'Let me look.',
      toolCalls: [{ name: 'search_products', args: { query: 'shoes' } }],
      raw: parts,
    });
  });

  it('is disabled without a key and never calls out', async () => {
    const fetch = jest.fn();
    const provider = new GeminiLlmProvider(undefined, {
      fetch: fetch as unknown as typeof globalThis.fetch,
      sleep: jest.fn(),
      random: () => 0,
    });

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({ code: 'LLM_DISABLED' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retries 429, 5xx and network errors with growing backoff, then succeeds', async () => {
    const { provider, fetch, deps } = makeProvider(status(429), new Error('socket hang up'));

    await expect(provider.generate(REQUEST)).resolves.toMatchObject({ text: 'ok' });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(deps.sleep).toHaveBeenNthCalledWith(1, 375);
    expect(deps.sleep).toHaveBeenNthCalledWith(2, 750);
  });

  it('gives up after the last retry with the upstream error', async () => {
    const failures = Array.from({ length: GEMINI_CHAT_MAX_RETRIES + 1 }, () => status(503));
    const { provider, fetch } = makeProvider(...failures);

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({
      code: 'LLM_UPSTREAM_ERROR',
      status: 503,
    });
    expect(fetch).toHaveBeenCalledTimes(GEMINI_CHAT_MAX_RETRIES + 1);
  });

  it('does not retry a rejected request (bad key, bad request)', async () => {
    const { provider, fetch } = makeProvider(status(403));

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({
      code: 'LLM_REJECTED',
      status: 403,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports a rate limit as such once retries run out', async () => {
    const failures = Array.from({ length: GEMINI_CHAT_MAX_RETRIES + 1 }, () => status(429));
    const { provider } = makeProvider(...failures);
    await expect(provider.generate(REQUEST)).rejects.toMatchObject({ code: 'LLM_RATE_LIMITED' });
  });

  it('does not retry once the caller aborted, and reports a timeout', async () => {
    const controller = new AbortController();
    const { provider, fetch } = makeProvider();
    fetch.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(new Error('aborted'));
    });

    await expect(provider.generate(REQUEST, { signal: controller.signal })).rejects.toMatchObject({
      code: 'LLM_TIMEOUT',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('treats a body that is not JSON as a bad response', async () => {
    const { provider } = makeProvider(new Response('not json', { status: 200 }));
    await expect(provider.generate(REQUEST)).rejects.toMatchObject({ code: 'LLM_BAD_RESPONSE' });
  });
});

describe('toGeminiContents', () => {
  it('maps user, model and tool turns, tool answers as a user turn', () => {
    expect(
      toGeminiContents([
        { role: 'user', text: 'hi' },
        {
          role: 'model',
          text: 'looking',
          toolCalls: [{ name: 'get_product', args: { slug: 'a' } }],
        },
        { role: 'tool', results: [{ name: 'get_product', response: { slug: 'a' } }] },
        { role: 'model' },
      ]),
    ).toEqual([
      { role: 'user', parts: [{ text: 'hi' }] },
      {
        role: 'model',
        parts: [
          { text: 'looking' },
          { functionCall: { name: 'get_product', args: { slug: 'a' } } },
        ],
      },
      {
        role: 'user',
        parts: [{ functionResponse: { name: 'get_product', response: { slug: 'a' } } }],
      },
      { role: 'model', parts: [] },
    ]);
  });

  it("sends the model's raw parts back unchanged (thought signatures)", () => {
    const raw = [{ functionCall: { name: 'x', args: {} }, thoughtSignature: 'abc' }];
    expect(toGeminiContents([{ role: 'model', text: 'ignored', raw }])).toEqual([
      { role: 'model', parts: raw },
    ]);
  });
});

describe('fromGeminiResponse', () => {
  it('skips thought parts and joins the text', () => {
    expect(
      fromGeminiResponse({
        candidates: [
          { content: { parts: [{ text: 'secret plan', thought: true }, { text: 'Hello' }] } },
        ],
      }),
    ).toMatchObject({ text: 'Hello', toolCalls: [] });
  });

  it('gives an empty turn for a prompt Gemini blocked', () => {
    expect(fromGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } })).toEqual({
      toolCalls: [],
    });
  });

  it('gives no text when the candidate has no parts', () => {
    expect(fromGeminiResponse({ candidates: [{ content: {} }] })).toEqual({
      text: undefined,
      toolCalls: [],
      raw: [],
    });
  });

  it('defaults missing function arguments to an empty object', () => {
    expect(
      fromGeminiResponse({
        candidates: [{ content: { parts: [{ functionCall: { name: 'x' } }] } }],
      }).toolCalls,
    ).toEqual([{ name: 'x', args: {} }]);
  });

  it.each([
    ['null', null],
    ['a string', 'oops'],
    ['no candidates and no block reason', {}],
    ['parts that are not a list', { candidates: [{ content: { parts: 'x' } }] }],
    [
      'a function call without a name',
      { candidates: [{ content: { parts: [{ functionCall: {} }] } }] },
    ],
  ])('refuses %s', (_label, body) => {
    expect(() => fromGeminiResponse(body)).toThrow(LlmError);
  });
});

describe('GeminiLlmProvider errors and model choice', () => {
  const googleError = (code: number, word: string, message = 'quota details') =>
    Response.json({ error: { code, status: word, message } }, { status: code });

  it("keeps Gemini's own status word, never its message", async () => {
    const failures = Array.from({ length: GEMINI_CHAT_MAX_RETRIES + 1 }, () =>
      googleError(429, 'RESOURCE_EXHAUSTED', 'secret prompt echo'),
    );
    const { provider } = makeProvider(...failures);

    const failure = provider.generate(REQUEST);

    await expect(failure).rejects.toMatchObject({
      code: 'LLM_RATE_LIMITED',
      status: 429,
      upstreamStatus: 'RESOURCE_EXHAUSTED',
    });
    await expect(failure).rejects.not.toHaveProperty('message', expect.stringContaining('secret'));
  });

  it('drops a status that is not a bare word', async () => {
    const { provider } = makeProvider(googleError(404, 'not found: gemini-x'));

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({
      code: 'LLM_REJECTED',
      status: 404,
      upstreamStatus: undefined,
    });
  });

  it('calls the model it was given', async () => {
    const sent: string[] = [];
    const provider = new GeminiLlmProvider(
      KEY,
      {
        fetch: ((input: string) => {
          sent.push(input);
          return Promise.resolve(answer([{ text: 'ok' }]));
        }) as unknown as typeof globalThis.fetch,
        sleep: jest.fn(),
        random: () => 0,
      },
      'gemini-3.1-flash-lite',
    );

    await provider.generate(REQUEST);

    expect(provider.model).toBe('gemini-3.1-flash-lite');
    expect(sent[0]).toBe(`${GEMINI_API_BASE}/models/gemini-3.1-flash-lite:generateContent`);
  });

  const urlsOf = (fetch: jest.Mock) =>
    fetch.mock.calls.map(([url]) => String(url).split('/models/')[1]);

  function makeFallback(...responses: (Response | Error)[]) {
    const fetch = jest.fn();
    for (const response of responses) {
      if (response instanceof Error) fetch.mockRejectedValueOnce(response);
      else fetch.mockResolvedValueOnce(response);
    }
    const provider = new GeminiLlmProvider(
      KEY,
      {
        fetch: fetch as unknown as typeof globalThis.fetch,
        sleep: jest.fn().mockResolvedValue(undefined),
        random: () => 0,
      },
      ['gemini-a', 'gemini-b'],
    );
    return { provider, fetch };
  }

  it('hands over to the next model when the first stays busy', async () => {
    const busy = Array.from({ length: GEMINI_CHAT_MAX_RETRIES + 1 }, () =>
      googleError(503, 'UNAVAILABLE'),
    );
    const { provider, fetch } = makeFallback(...busy, answer([{ text: 'ok' }]));

    await expect(provider.generate(REQUEST)).resolves.toMatchObject({ text: 'ok' });
    expect(provider.model).toBe('gemini-a,gemini-b');
    expect(urlsOf(fetch)).toEqual([
      ...busy.map(() => 'gemini-a:generateContent'),
      'gemini-b:generateContent',
    ]);
  });

  it('hands over at once when Gemini does not serve the first model to this key', async () => {
    const { provider, fetch } = makeFallback(
      googleError(404, 'NOT_FOUND'),
      answer([{ text: 'ok' }]),
    );

    await expect(provider.generate(REQUEST)).resolves.toMatchObject({ text: 'ok' });
    expect(urlsOf(fetch)).toEqual(['gemini-a:generateContent', 'gemini-b:generateContent']);
  });

  it('does not try another model for a rejected key or request', async () => {
    const { provider, fetch } = makeFallback(googleError(403, 'PERMISSION_DENIED'));

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({ code: 'LLM_REJECTED' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reports the last model's error when every model stays busy", async () => {
    const tries = (GEMINI_CHAT_MAX_RETRIES + 1) * 2;
    const busy = Array.from({ length: tries }, () => googleError(429, 'RESOURCE_EXHAUSTED'));
    const { provider, fetch } = makeFallback(...busy);

    await expect(provider.generate(REQUEST)).rejects.toMatchObject({
      code: 'LLM_RATE_LIMITED',
      upstreamStatus: 'RESOURCE_EXHAUSTED',
    });
    expect(fetch).toHaveBeenCalledTimes(tries);
  });

  it('stops trying models once the caller gave up', async () => {
    const controller = new AbortController();
    const { provider, fetch } = makeFallback();
    fetch.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve(googleError(503, 'UNAVAILABLE'));
    });

    await expect(provider.generate(REQUEST, { signal: controller.signal })).rejects.toMatchObject({
      code: 'LLM_TIMEOUT',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
