import { createEmbeddingProvider, createLlmProvider, embeddingProvider } from './ai.providers';
import { EmbeddingProvider } from './embedding-provider';
import { FakeAiProvider } from './fake-ai.provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';
import { GeminiLlmProvider } from './gemini-llm.provider';

import type { AppConfigService } from '../config/app-config.service';

describe('createEmbeddingProvider', () => {
  it('uses the deterministic fake when configured', () => {
    expect(createEmbeddingProvider({ EMBEDDING_PROVIDER: 'fake' })).toBeInstanceOf(
      FakeEmbeddingProvider,
    );
  });

  it('uses Gemini otherwise, disabled until the key is set', async () => {
    const provider = createEmbeddingProvider({ EMBEDDING_PROVIDER: 'gemini' });

    expect(provider).toBeInstanceOf(GeminiEmbeddingProvider);
    await expect(provider.embed(['x'], 'document')).rejects.toMatchObject({
      code: 'EMBEDDING_DISABLED',
    });
  });

  it('is the Nest provider of EmbeddingProvider, built from config', () => {
    const config = {
      get: jest.fn((key: string) => (key === 'EMBEDDING_PROVIDER' ? 'fake' : undefined)),
    };
    const provider = embeddingProvider as {
      provide: unknown;
      useFactory: (config: AppConfigService) => EmbeddingProvider;
    };

    expect(provider.provide).toBe(EmbeddingProvider);
    expect(provider.useFactory(config as unknown as AppConfigService)).toBeInstanceOf(
      FakeEmbeddingProvider,
    );
    expect(config.get).toHaveBeenCalledWith('GEMINI_API_KEY');
  });
});

describe('createLlmProvider', () => {
  const demo = jest.fn(() => ({ text: 'demo answer', toolCalls: [] }));

  it('uses the fake, answering with the demo behaviour, when configured', async () => {
    const provider = createLlmProvider({ AI_PROVIDER: 'fake' }, demo);

    expect(provider).toBeInstanceOf(FakeAiProvider);
    const request = { system: 's', messages: [], tools: [], temperature: 0, maxOutputTokens: 10 };
    await expect(provider.generate(request)).resolves.toEqual({
      text: 'demo answer',
      toolCalls: [],
    });
    expect(demo).toHaveBeenCalledWith(request);
  });

  it('uses Gemini otherwise, disabled until the key is set', async () => {
    const provider = createLlmProvider({ AI_PROVIDER: 'gemini' }, demo);

    expect(provider).toBeInstanceOf(GeminiLlmProvider);
    await expect(
      provider.generate({
        system: 's',
        messages: [],
        tools: [],
        temperature: 0,
        maxOutputTokens: 1,
      }),
    ).rejects.toMatchObject({ code: 'LLM_DISABLED' });
  });
});
