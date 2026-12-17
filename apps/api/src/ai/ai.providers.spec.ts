import { createEmbeddingProvider, embeddingProvider } from './ai.providers';
import { EmbeddingProvider } from './embedding-provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';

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
