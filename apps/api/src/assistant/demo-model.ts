import { readShopperMessageBlock } from './assistant.prompt';

import type { LlmMessage, LlmRequest, LlmTurn } from '../ai/llm-provider';

/** "Add it", "buy", "ضيفه", "عايز أشتريه"…: the shopper wants the product they are looking at. */
const ADD_INTENT = /\b(add|buy)\b|ضيف|أضف|اضف|حط|اشتري|أشتري/i;

const WORDS = {
  found: { ar: 'دي اللي لقيتها:', en: "Here's what I found:" },
  none: {
    ar: 'مالقيتش حاجة مناسبة. جرّب كلمات تانية؟',
    en: "I couldn't find a match. Try other words?",
  },
  proposed: {
    ar: 'جهزتهولك، دوس تأكيد عشان يتضاف للسلة.',
    en: 'Ready for you: tap Confirm to add it to your cart.',
  },
  failed: { ar: 'معلش، ماقدرتش أعمل ده.', en: "Sorry, I couldn't do that." },
} as const;

function lastShopperMessage(messages: readonly LlmMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    // eslint-disable-next-line security/detect-object-injection -- index is a numeric position
    const message = messages[index];
    if (message?.role === 'user') return readShopperMessageBlock(message.text);
  }
  return null;
}

/** True when the shopper asks to add something without a product page in view. */
function wantsToAddFromSearch(shopper: ReturnType<typeof lastShopperMessage>) {
  return shopper?.contextProductSlug === undefined && ADD_INTENT.test(shopper?.text ?? '');
}

/**
 * The assistant's model when `AI_PROVIDER=fake` (local development without a key, and E2E): no
 * AI at all, just enough rules to walk the real tools. It searches for what the shopper typed,
 * proposes the product they are viewing when they ask to add it (or, with no product in view,
 * the best match for what they named), and lists what it found as cards. Deterministic, so E2E
 * can assert on it.
 */
export function demoShopperTurn(request: LlmRequest): LlmTurn {
  const shopper = lastShopperMessage(request.messages);
  const locale = shopper?.locale ?? 'en';
  const last = request.messages.at(-1);

  if (last?.role === 'tool') {
    const [result] = last.results;
    const response = result?.response ?? {};
    // eslint-disable-next-line security/detect-object-injection -- locale is a closed union
    if (response.proposed === true) return { text: WORDS.proposed[locale], toolCalls: [] };
    if (Array.isArray(response.products)) {
      const [best] = response.products as { slug: string }[];
      if (best !== undefined && wantsToAddFromSearch(shopper)) {
        return {
          toolCalls: [{ name: 'propose_add_to_cart', args: { slug: best.slug, quantity: 1 } }],
        };
      }
      const slugs = (response.products as { slug: string }[]).map(({ slug }) => `[[${slug}]]`);
      return {
        // eslint-disable-next-line security/detect-object-injection -- locale is a closed union
        text: slugs.length > 0 ? `${WORDS.found[locale]} ${slugs.join(' ')}` : WORDS.none[locale],
        toolCalls: [],
      };
    }
    // eslint-disable-next-line security/detect-object-injection -- locale is a closed union
    return { text: WORDS.failed[locale], toolCalls: [] };
  }

  if (shopper === null) return { text: WORDS.failed.en, toolCalls: [] };
  if (shopper.contextProductSlug !== undefined && ADD_INTENT.test(shopper.text)) {
    return {
      toolCalls: [
        { name: 'propose_add_to_cart', args: { slug: shopper.contextProductSlug, quantity: 1 } },
      ],
    };
  }
  return {
    toolCalls: [{ name: 'search_products', args: { query: shopper.text.slice(0, 200), limit: 3 } }],
  };
}
