import { type HttpException, Logger } from '@nestjs/common';

import { ASSISTANT_RATE_LIMIT, ErrorCode } from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import {
  AssistantUnavailableError,
  type AgentOutput,
  type AssistantAgent,
} from './assistant.agent';
import { FALLBACK } from './assistant.prompt';
import { AssistantService, HISTORY_LIMIT, REPLY_MAX_CHARS } from './assistant.service';

import type { CartService } from '../cart/cart.service';
import type { ProductSummaryRecord } from '../catalog/catalog.repository';
import type { RateLimitRepository } from '../common/throttler/rate-limit.repository';
import type { AppConfigService } from '../config/app-config.service';
import type { AssistantRepository } from './assistant.repository';

const NOW = new Date('2026-12-17T10:00:00.000Z');

const record = (slug: string, priceEgp = 450): ProductSummaryRecord => ({
  id: `id-${slug}`,
  slug,
  nameAr: slug,
  nameEn: slug,
  categoryKey: 'sports',
  priceEgp,
  compareAtPriceEgp: null,
  imageUrl: '/x.webp',
  stock: 20,
});

function setup(output: Partial<AgentOutput> | Error = {}) {
  const agent = {
    run:
      output instanceof Error
        ? jest.fn().mockRejectedValue(output)
        : jest.fn().mockResolvedValue({ text: 'Hello', lastOffered: [], rounds: 1, ...output }),
  };
  const repository = {
    findConversation: jest.fn().mockResolvedValue(null),
    createConversation: jest
      .fn()
      .mockResolvedValue({ id: 'new-conv', cartId: 'cart-1', userId: null }),
    recentMessages: jest.fn().mockResolvedValue([]),
    saveExchange: jest.fn().mockResolvedValue(undefined),
    findActiveSummaries: jest.fn((slugs: string[]) =>
      Promise.resolve(slugs.filter((slug) => slug !== 'hidden').map((slug) => record(slug))),
    ),
    findAction: jest.fn().mockResolvedValue({
      id: 'a1',
      cartId: 'cart-1',
      productId: 'id-yoga-mat',
      quantity: 2,
      status: 'PENDING',
      expiresAt: new Date('2026-12-17T10:10:00.000Z'),
    }),
    findActiveSummariesById: jest.fn().mockResolvedValue([record('yoga-mat')]),
  };
  const carts = {
    ensureCart: jest.fn().mockResolvedValue({ cartId: 'cart-1', guestCartId: 'cart-1' }),
  };
  const limits = { hit: jest.fn().mockResolvedValue({ hits: 1, expiresAt: NOW }) };
  const config = { get: jest.fn().mockReturnValue(200) };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const service = new AssistantService(
    agent as unknown as AssistantAgent,
    repository as unknown as AssistantRepository,
    carts as unknown as CartService,
    limits as unknown as RateLimitRepository,
    config as unknown as AppConfigService,
    clock,
  );
  return { service, agent, repository, carts, limits, config };
}

const input = { text: 'running shoes', locale: 'en' as const };

async function httpError(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    const http = error as HttpException;
    return { status: http.getStatus(), code: (http.getResponse() as { code: string }).code };
  }
  throw new Error('expected a rejection');
}

beforeAll(() => {
  // Each reply is logged; keep the test output readable.
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe('AssistantService.message', () => {
  it('starts a conversation on the shopper cart, runs the agent and stores the exchange', async () => {
    const { service, agent, repository, carts } = setup({ text: 'Hi there' });

    const result = await service.message({ guestCartId: 'cart-1' }, input);

    expect(carts.ensureCart).toHaveBeenCalledWith({ guestCartId: 'cart-1' });
    expect(repository.createConversation).toHaveBeenCalledWith('cart-1', undefined);
    expect(repository.recentMessages).toHaveBeenCalledWith('new-conv', HISTORY_LIMIT);
    expect(agent.run).toHaveBeenCalledWith({
      conversationId: 'new-conv',
      cartId: 'cart-1',
      locale: 'en',
      history: [],
      text: 'running shoes',
      contextProductSlug: undefined,
    });
    expect(repository.saveExchange).toHaveBeenCalledWith(
      'new-conv',
      'running shoes',
      'Hi there',
      NOW,
    );
    expect(result).toEqual({
      response: { conversationId: 'new-conv', reply: { text: 'Hi there' } },
      guestCartId: 'cart-1',
    });
  });

  it('leaves the cookie alone for a signed-in shopper', async () => {
    const { service, carts } = setup();
    carts.ensureCart.mockResolvedValue({ cartId: 'user-cart' });

    await expect(service.message({ userId: 'u1' }, input)).resolves.not.toHaveProperty(
      'guestCartId',
    );
  });

  describe('conversations', () => {
    it('continues a conversation on the same cart', async () => {
      const { service, repository } = setup();
      repository.findConversation.mockResolvedValue({ id: 'c1', cartId: 'cart-1', userId: null });

      const result = await service.message({}, { ...input, conversationId: 'c1' });

      expect(result.response.conversationId).toBe('c1');
      expect(repository.createConversation).not.toHaveBeenCalled();
    });

    it("continues the account's conversation even from another cart", async () => {
      const { service, repository } = setup();
      repository.findConversation.mockResolvedValue({ id: 'c1', cartId: 'old', userId: 'u1' });

      const result = await service.message({ userId: 'u1' }, { ...input, conversationId: 'c1' });

      expect(result.response.conversationId).toBe('c1');
    });

    it.each([
      ['an unknown id', null],
      ["another guest's conversation", { id: 'c1', cartId: 'other-cart', userId: null }],
      ["another account's conversation", { id: 'c1', cartId: 'other-cart', userId: 'u2' }],
    ])('starts a new conversation for %s, never joining it', async (_label, found) => {
      const { service, repository } = setup();
      repository.findConversation.mockResolvedValue(found);

      const result = await service.message({ userId: 'u1' }, { ...input, conversationId: 'c1' });

      expect(result.response.conversationId).toBe('new-conv');
      expect(repository.createConversation).toHaveBeenCalledWith('cart-1', 'u1');
    });
  });

  describe('reply products', () => {
    it('shows the marked products with the database price, whatever the model wrote', async () => {
      const { service } = setup({
        text: 'Get [[yoga-mat]] for only 1 EGP!',
        lastOffered: ['other'],
      });

      const { response } = await service.message({}, input);

      expect(response.reply.text).toBe('Get for only 1 EGP!');
      expect(response.reply.products).toEqual([
        expect.objectContaining({ slug: 'yoga-mat', priceEgp: 450 }),
      ]);
    });

    it('drops marked products that are unknown or hidden', async () => {
      const { service } = setup({ text: 'See [[hidden]] and [[yoga-mat]]' });

      const { response } = await service.message({}, input);

      expect(response.reply.products?.map((product) => product.slug)).toEqual(['yoga-mat']);
    });

    it('falls back to what the last tool returned when the model marks nothing', async () => {
      const { service, repository } = setup({ text: 'Some options.', lastOffered: ['a', 'b'] });

      const { response } = await service.message({}, input);

      expect(repository.findActiveSummaries).toHaveBeenCalledWith(['a', 'b']);
      expect(response.reply.products?.map((product) => product.slug)).toEqual(['a', 'b']);
    });

    it('shows at most 6 cards and a short sentence when the model wrote only cards', async () => {
      const slugs = Array.from({ length: 8 }, (_, index) => `p${index}`);
      const { service } = setup({ text: slugs.map((slug) => `[[${slug}]]`).join(' ') });

      const { response } = await service.message({}, { ...input, locale: 'ar' });

      expect(response.reply.products).toHaveLength(6);
      expect(response.reply.text).toBe(FALLBACK.onlyCards.ar);
    });

    it('caps a runaway reply', async () => {
      const { service } = setup({ text: 'a'.repeat(REPLY_MAX_CHARS + 100) });
      const { response } = await service.message({}, input);
      expect(response.reply.text).toHaveLength(REPLY_MAX_CHARS);
    });
  });

  describe('pending action', () => {
    it('describes the proposal with the product as the database has it', async () => {
      const { service } = setup({ text: 'Tap confirm', proposedActionId: 'a1' });

      const { response } = await service.message({}, input);

      expect(response.reply.pendingAction).toEqual({
        id: 'a1',
        type: 'ADD_TO_CART',
        product: expect.objectContaining({ slug: 'yoga-mat', priceEgp: 450 }) as unknown,
        quantity: 2,
        expiresAt: '2026-12-17T10:10:00.000Z',
      });
    });

    it('leaves the proposal out if its action or product is gone', async () => {
      const { service, repository } = setup({ text: 'x', proposedActionId: 'a1' });
      repository.findActiveSummariesById.mockResolvedValue([]);
      expect((await service.message({}, input)).response.reply.pendingAction).toBeUndefined();

      repository.findAction.mockResolvedValue(null);
      expect((await service.message({}, input)).response.reply.pendingAction).toBeUndefined();
    });
  });

  describe('limits', () => {
    it('counts each message against the cart and the daily cap', async () => {
      const { service, limits } = setup();

      await service.message({}, input);

      expect(limits.hit).toHaveBeenNthCalledWith(1, 'assistant:cart:cart-1', 10 * 60_000);
      expect(limits.hit).toHaveBeenNthCalledWith(2, 'assistant:daily', 24 * 60 * 60_000);
    });

    it(`answers 429 past ${ASSISTANT_RATE_LIMIT} messages in the window, before the model`, async () => {
      const { service, limits, agent } = setup();
      limits.hit.mockResolvedValue({ hits: ASSISTANT_RATE_LIMIT + 1, expiresAt: NOW });

      await expect(httpError(service.message({}, input))).resolves.toEqual({
        status: 429,
        code: ErrorCode.RATE_LIMITED,
      });
      expect(agent.run).not.toHaveBeenCalled();
    });

    it('answers 503 once the daily cap is reached', async () => {
      const { service, limits, config, agent } = setup();
      config.get.mockReturnValue(2);
      limits.hit
        .mockResolvedValueOnce({ hits: 1, expiresAt: NOW })
        .mockResolvedValueOnce({ hits: 3, expiresAt: NOW });

      await expect(httpError(service.message({}, input))).resolves.toEqual({
        status: 503,
        code: ErrorCode.ASSISTANT_UNAVAILABLE,
      });
      expect(config.get).toHaveBeenCalledWith('ASSISTANT_DAILY_CAP');
      expect(agent.run).not.toHaveBeenCalled();
    });
  });

  it('answers 503 ASSISTANT_UNAVAILABLE when the model is down, storing nothing', async () => {
    const { service, repository } = setup(new AssistantUnavailableError('LLM_UPSTREAM_ERROR'));

    await expect(httpError(service.message({}, input))).resolves.toEqual({
      status: 503,
      code: ErrorCode.ASSISTANT_UNAVAILABLE,
    });
    expect(repository.saveExchange).not.toHaveBeenCalled();
  });

  it('lets an unexpected error through', async () => {
    const { service } = setup(new TypeError('bug'));
    await expect(service.message({}, input)).rejects.toThrow(TypeError);
  });
});
