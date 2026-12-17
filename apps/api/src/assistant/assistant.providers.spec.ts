import { FakeAiProvider } from '../ai/fake-ai.provider';
import { LlmProvider } from '../ai/llm-provider';
import { llmProvider } from './assistant.providers';

import type { AppConfigService } from '../config/app-config.service';

const factory = llmProvider as {
  provide: unknown;
  useFactory: (config: AppConfigService) => LlmProvider;
};

function config(values: Record<string, string>) {
  const map = new Map(Object.entries(values));
  return { get: jest.fn((key: string) => map.get(key)) } as unknown as AppConfigService;
}

describe('llmProvider', () => {
  // Which provider each AI_PROVIDER value selects is tested in ai/ai.providers.spec.ts.
  it('provides the LlmProvider from AI_PROVIDER', () => {
    expect(factory.provide).toBe(LlmProvider);
    expect(factory.useFactory(config({ AI_PROVIDER: 'fake' }))).toBeInstanceOf(FakeAiProvider);
  });

  it('plays the demo model when fake, so local development works without a key', async () => {
    const provider = factory.useFactory(config({ AI_PROVIDER: 'fake' }));
    const turn = await provider.generate({
      system: 's',
      messages: [{ role: 'user', text: 'no shopper block' }],
      tools: [],
      temperature: 0,
      maxOutputTokens: 10,
    });
    expect(turn.toolCalls).toEqual([]);
  });
});
