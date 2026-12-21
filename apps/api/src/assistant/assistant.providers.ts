import { type Provider } from '@nestjs/common';

import { createLlmProvider } from '../ai/ai.providers';
import { LlmProvider } from '../ai/llm-provider';
import { AppConfigService } from '../config/app-config.service';
import { demoShopperTurn } from './demo-model';

/** The assistant's chat model, from `AI_PROVIDER`; the fake plays the rule-based demo model. */
export const llmProvider: Provider = {
  provide: LlmProvider,
  inject: [AppConfigService],
  useFactory: (config: AppConfigService) =>
    createLlmProvider(
      {
        AI_PROVIDER: config.get('AI_PROVIDER'),
        GEMINI_API_KEY: config.get('GEMINI_API_KEY'),
        GEMINI_CHAT_MODEL: config.get('GEMINI_CHAT_MODEL'),
      },
      demoShopperTurn,
    ),
};
