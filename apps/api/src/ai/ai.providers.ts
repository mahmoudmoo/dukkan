import { type Provider } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { EmbeddingProvider } from './embedding-provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';

/** What picks the embedding provider: the two validated env values. */
export interface EmbeddingConfig {
  EMBEDDING_PROVIDER: 'gemini' | 'fake';
  GEMINI_API_KEY?: string | undefined;
}

/**
 * Picks the embedding provider. `fake` never reaches production (`EnvSchema` refuses it there),
 * so production always uses Gemini, which answers EMBEDDING_DISABLED until the key is set.
 */
export function createEmbeddingProvider(config: EmbeddingConfig): EmbeddingProvider {
  if (config.EMBEDDING_PROVIDER === 'fake') {
    return new FakeEmbeddingProvider();
  }
  return new GeminiEmbeddingProvider(config.GEMINI_API_KEY);
}

export const embeddingProvider: Provider = {
  provide: EmbeddingProvider,
  inject: [AppConfigService],
  useFactory: (config: AppConfigService) =>
    createEmbeddingProvider({
      EMBEDDING_PROVIDER: config.get('EMBEDDING_PROVIDER'),
      GEMINI_API_KEY: config.get('GEMINI_API_KEY'),
    }),
};
