import { type Provider } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { EmbeddingProvider } from './embedding-provider';
import { FakeAiProvider } from './fake-ai.provider';
import { FakeEmbeddingProvider } from './fake-embedding.provider';
import { GeminiEmbeddingProvider } from './gemini-embedding.provider';
import { GEMINI_CHAT_MODEL, GeminiLlmProvider } from './gemini-llm.provider';
import { type LlmProvider, type LlmRequest, type LlmTurn } from './llm-provider';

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

/** What picks the chat model: the two validated env values. */
export interface LlmConfig {
  AI_PROVIDER: 'gemini' | 'fake';
  GEMINI_API_KEY?: string | undefined;
  GEMINI_CHAT_MODEL?: readonly string[] | undefined;
}

/**
 * Picks the assistant's chat model. `fake` never reaches production (`EnvSchema` refuses it), so
 * production always uses Gemini, which answers LLM_DISABLED (the assistant's 503) until the key
 * is set. `demo` is the fake's behaviour once its (empty) script is used up.
 */
export function createLlmProvider(
  config: LlmConfig,
  demo: (request: LlmRequest) => LlmTurn,
): LlmProvider {
  if (config.AI_PROVIDER === 'fake') {
    return new FakeAiProvider([], demo);
  }
  return new GeminiLlmProvider(
    config.GEMINI_API_KEY,
    undefined,
    config.GEMINI_CHAT_MODEL ?? GEMINI_CHAT_MODEL,
  );
}
