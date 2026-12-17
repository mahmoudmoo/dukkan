import { shopperMessageBlock } from './assistant.prompt';
import { demoShopperTurn } from './demo-model';

import type { LlmMessage, LlmRequest } from '../ai/llm-provider';

function request(messages: LlmMessage[]): LlmRequest {
  return { system: 's', messages, tools: [], temperature: 0.3, maxOutputTokens: 600 };
}

const user = (text: string, locale: 'ar' | 'en' = 'en', slug?: string): LlmMessage => ({
  role: 'user',
  text: shopperMessageBlock(text, locale, slug),
});

const toolResult = (response: Record<string, unknown>): LlmMessage => ({
  role: 'tool',
  results: [{ name: 'search_products', response }],
});

describe('demoShopperTurn', () => {
  it('searches for what the shopper typed', () => {
    expect(demoShopperTurn(request([user('running shoes')]))).toEqual({
      toolCalls: [{ name: 'search_products', args: { query: 'running shoes', limit: 3 } }],
    });
  });

  it('proposes the product being viewed when the shopper asks to add it', () => {
    expect(demoShopperTurn(request([user('ضيفه للسلة', 'ar', 'trail-shoe')]))).toEqual({
      toolCalls: [{ name: 'propose_add_to_cart', args: { slug: 'trail-shoe', quantity: 1 } }],
    });
  });

  it('only searches when there is no product in view', () => {
    expect(demoShopperTurn(request([user('add it')])).toolCalls[0]?.name).toBe('search_products');
  });

  it('proposes the best match when the shopper asks to add a product they named', () => {
    const found = toolResult({ products: [{ slug: 'steel-bottle' }, { slug: 'mat' }] });
    expect(demoShopperTurn(request([user('add the water bottle'), found]))).toEqual({
      toolCalls: [{ name: 'propose_add_to_cart', args: { slug: 'steel-bottle', quantity: 1 } }],
    });
    expect(
      demoShopperTurn(request([user('add the water bottle'), toolResult({ products: [] })])).text,
    ).toMatch(/couldn't find/);
  });

  it('lists found products as card markers in the shopper language', () => {
    const turn = demoShopperTurn(
      request([user('سماعة', 'ar'), toolResult({ products: [{ slug: 'a' }, { slug: 'b' }] })]),
    );
    expect(turn).toEqual({ text: 'دي اللي لقيتها: [[a]] [[b]]', toolCalls: [] });
  });

  it('says so when nothing matched, when a proposal is ready, and when a tool failed', () => {
    expect(demoShopperTurn(request([user('x'), toolResult({ products: [] })])).text).toMatch(
      /couldn't find/,
    );
    expect(demoShopperTurn(request([user('x'), toolResult({ proposed: true })])).text).toMatch(
      /Confirm/,
    );
    expect(demoShopperTurn(request([user('x'), toolResult({ error: 'not_found' })])).text).toBe(
      "Sorry, I couldn't do that.",
    );
  });

  it('answers in English when it cannot read a shopper message', () => {
    expect(demoShopperTurn(request([{ role: 'user', text: 'no block here' }]))).toEqual({
      text: "Sorry, I couldn't do that.",
      toolCalls: [],
    });
  });
});
