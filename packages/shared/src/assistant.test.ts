import { describe, expect, it } from 'vitest';

import {
  ASSISTANT_PROPOSE_MAX_QUANTITY,
  ASSISTANT_REPLY_PRODUCTS_MAX,
  ASSISTANT_TEXT_MAX_LENGTH,
  AssistantActionParamsSchema,
  AssistantConfirmResponseSchema,
  AssistantMessageInputSchema,
  AssistantMessageResponseSchema,
  AssistantRejectResponseSchema,
} from './assistant';

const product = {
  id: 'p1',
  slug: 'yoga-mat',
  nameAr: 'مات يوجا',
  nameEn: 'Yoga mat',
  categoryKey: 'sports',
  priceEgp: 450,
  compareAtPriceEgp: null,
  discountPercent: null,
  imageUrl: '/img.webp',
  stockState: 'in_stock',
  stockLeft: null,
} as const;

describe('AssistantMessageInputSchema', () => {
  it('trims the text and keeps the optional fields', () => {
    expect(
      AssistantMessageInputSchema.parse({
        conversationId: 'abc123',
        text: '  عايز سماعة  ',
        locale: 'ar',
        contextProductSlug: 'yoga-mat',
      }),
    ).toEqual({
      conversationId: 'abc123',
      text: 'عايز سماعة',
      locale: 'ar',
      contextProductSlug: 'yoga-mat',
    });
  });

  it('accepts a first message with no conversation', () => {
    expect(AssistantMessageInputSchema.parse({ text: 'hi', locale: 'en' })).toEqual({
      text: 'hi',
      locale: 'en',
    });
  });

  it.each([
    ['a blank text', { text: '   ', locale: 'en' }],
    ['a text over the limit', { text: 'a'.repeat(ASSISTANT_TEXT_MAX_LENGTH + 1), locale: 'en' }],
    ['an unknown locale', { text: 'hi', locale: 'fr' }],
    ['a missing locale', { text: 'hi' }],
    ['a conversation id with symbols', { text: 'hi', locale: 'en', conversationId: '../x' }],
    ['a bad product slug', { text: 'hi', locale: 'en', contextProductSlug: 'Bad Slug' }],
  ])('rejects %s', (_label, input) => {
    expect(AssistantMessageInputSchema.safeParse(input).success).toBe(false);
  });

  it('accepts exactly the longest text', () => {
    const text = 'a'.repeat(ASSISTANT_TEXT_MAX_LENGTH);
    expect(AssistantMessageInputSchema.parse({ text, locale: 'en' }).text).toBe(text);
  });
});

describe('AssistantMessageResponseSchema', () => {
  it('accepts a reply with products and a pending action', () => {
    const body = {
      conversationId: 'c1',
      reply: {
        text: 'Here you go',
        products: [product],
        pendingAction: {
          id: 'a1',
          type: 'ADD_TO_CART',
          product,
          quantity: 2,
          expiresAt: '2026-12-17T10:00:00.000Z',
        },
      },
    };
    expect(AssistantMessageResponseSchema.parse(body)).toEqual(body);
  });

  it('accepts a text-only reply', () => {
    expect(
      AssistantMessageResponseSchema.parse({ conversationId: 'c1', reply: { text: 'Hi' } }),
    ).toEqual({ conversationId: 'c1', reply: { text: 'Hi' } });
  });

  it('refuses a proposal above the most the assistant may propose', () => {
    const body = {
      conversationId: 'c1',
      reply: {
        text: 'x',
        pendingAction: {
          id: 'a1',
          type: 'ADD_TO_CART',
          product,
          quantity: ASSISTANT_PROPOSE_MAX_QUANTITY + 1,
          expiresAt: '2026-12-17T10:00:00.000Z',
        },
      },
    };
    expect(AssistantMessageResponseSchema.safeParse(body).success).toBe(false);
  });

  it('refuses more product cards than a reply may carry', () => {
    const products = Array.from({ length: ASSISTANT_REPLY_PRODUCTS_MAX + 1 }, () => product);
    const body = { conversationId: 'c1', reply: { text: 'x', products } };
    expect(AssistantMessageResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe('action schemas', () => {
  it('accepts a cuid action id and refuses anything else', () => {
    expect(AssistantActionParamsSchema.parse({ id: 'k9x2abc' })).toEqual({ id: 'k9x2abc' });
    expect(AssistantActionParamsSchema.safeParse({ id: 'A-1' }).success).toBe(false);
  });

  it('describes the confirm and reject answers', () => {
    expect(AssistantConfirmResponseSchema.parse({ status: 'CONFIRMED', cartItemCount: 3 })).toEqual(
      { status: 'CONFIRMED', cartItemCount: 3 },
    );
    expect(AssistantRejectResponseSchema.parse({ status: 'REJECTED' })).toEqual({
      status: 'REJECTED',
    });
  });
});
