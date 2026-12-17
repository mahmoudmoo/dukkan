import { FakeAiProvider } from './fake-ai.provider';
import { LlmError, type LlmRequest } from './llm-provider';

const request = (text = 'hi'): LlmRequest => ({
  system: 'system',
  messages: [{ role: 'user', text }],
  tools: [],
  temperature: 0.3,
  maxOutputTokens: 100,
});

describe('FakeAiProvider', () => {
  it('answers each round with the next scripted step and records the requests', async () => {
    const provider = new FakeAiProvider([
      { toolCalls: [{ name: 'search_products', args: { query: 'mat' } }] },
      (sent) => ({ text: `rounds so far: ${sent.messages.length}`, toolCalls: [] }),
    ]);

    await expect(provider.generate(request('one'))).resolves.toEqual({
      toolCalls: [{ name: 'search_products', args: { query: 'mat' } }],
    });
    await expect(provider.generate(request('two'))).resolves.toEqual({
      text: 'rounds so far: 1',
      toolCalls: [],
    });
    expect(provider.requests.map((sent) => sent.messages[0])).toEqual([
      { role: 'user', text: 'one' },
      { role: 'user', text: 'two' },
    ]);
    expect(provider.remaining).toBe(0);
  });

  it('throws a scripted error, like an outage', async () => {
    const provider = new FakeAiProvider([new LlmError('LLM_UPSTREAM_ERROR', 503)]);
    await expect(provider.generate(request())).rejects.toMatchObject({
      code: 'LLM_UPSTREAM_ERROR',
    });
  });

  it('turns a throwing step into a rejection', async () => {
    const provider = new FakeAiProvider([
      () => {
        throw new Error('bad step');
      },
    ]);
    await expect(provider.generate(request())).rejects.toThrow('bad step');
  });

  it('fails loudly when the script runs out and there is no fallback', async () => {
    await expect(new FakeAiProvider().generate(request())).rejects.toThrow(/script ran out/);
  });

  it('uses the fallback once the script is used up', async () => {
    const fallback = jest.fn(() => ({ text: 'fallback', toolCalls: [] }));
    const provider = new FakeAiProvider([{ text: 'scripted', toolCalls: [] }], fallback);

    await provider.generate(request());
    await expect(provider.generate(request())).resolves.toEqual({
      text: 'fallback',
      toolCalls: [],
    });
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it('times out when the caller already gave up', async () => {
    const provider = new FakeAiProvider([{ text: 'never', toolCalls: [] }]);
    const controller = new AbortController();
    controller.abort();

    await expect(provider.generate(request(), { signal: controller.signal })).rejects.toMatchObject(
      { code: 'LLM_TIMEOUT' },
    );
  });

  it('reset replaces the script and forgets the requests', async () => {
    const provider = new FakeAiProvider([{ text: 'old', toolCalls: [] }]);
    await provider.generate(request());

    provider.reset([{ text: 'new', toolCalls: [] }]);

    expect(provider.requests).toHaveLength(0);
    await expect(provider.generate(request())).resolves.toMatchObject({ text: 'new' });
    provider.reset();
    expect(provider.remaining).toBe(0);
  });
});
