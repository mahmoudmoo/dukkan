import { Clock } from '../common/time/clock';
import { AssistantTools, DESCRIPTION_MAX_CHARS, type ToolContext } from './assistant.tools';

import type { SearchService } from '../search/search.service';
import type { AssistantProductRecord, AssistantRepository } from './assistant.repository';

const NOW = new Date('2026-12-17T10:00:00.000Z');

function product(overrides: Partial<AssistantProductRecord> = {}): AssistantProductRecord {
  return {
    id: 'p1',
    slug: 'yoga-mat',
    nameAr: 'مات يوجا',
    nameEn: 'Yoga mat',
    categoryKey: 'sports',
    priceEgp: 450,
    compareAtPriceEgp: 600,
    imageUrl: '/mat.webp',
    stock: 3,
    descriptionAr: 'مات خفيف',
    descriptionEn: 'A light mat',
    ...overrides,
  };
}

const summary = (slug: string, stockState = 'in_stock') => ({
  product: {
    id: slug,
    slug,
    nameAr: `ar ${slug}`,
    nameEn: `en ${slug}`,
    categoryKey: 'sports',
    priceEgp: 100,
    compareAtPriceEgp: null,
    discountPercent: null,
    imageUrl: '/x.webp',
    stockState,
    stockLeft: null,
  },
  matchPercent: 80,
  matchedBy: 'both',
});

function setup() {
  const search = {
    search: jest.fn().mockResolvedValue({
      query: 'mat',
      results: [summary('yoga-mat'), summary('old-mat', 'out_of_stock')],
      tookMs: 3,
      degraded: false,
    }),
  };
  const repository = {
    recordToolCall: jest.fn().mockResolvedValue(undefined),
    findActiveProduct: jest.fn().mockResolvedValue(product()),
    createAddToCartAction: jest.fn().mockResolvedValue({ id: 'a1' }),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const tools = new AssistantTools(
    search as unknown as SearchService,
    repository as unknown as AssistantRepository,
    clock,
  );
  const context: ToolContext = {
    conversationId: 'c1',
    cartId: 'cart-1',
    locale: 'en',
    lastOffered: [],
    calls: 0,
  };
  return { tools, search, repository, context };
}

describe('AssistantTools', () => {
  it('declares exactly the three allowed tools', () => {
    expect(setup().tools.declarations.map((tool) => tool.name)).toEqual([
      'search_products',
      'get_product',
      'propose_add_to_cart',
    ]);
  });

  describe('search_products', () => {
    it('runs the real search with the filters and returns slugs, names and DB prices', async () => {
      const { tools, search, context } = setup();

      const result = await tools.run(
        { name: 'search_products', args: { query: 'mat', category: 'sports', maxPrice: 500 } },
        context,
      );

      expect(search.search).toHaveBeenCalledWith({
        q: 'mat',
        limit: 4,
        category: 'sports',
        maxPrice: 500,
      });
      expect(result).toEqual({
        name: 'search_products',
        response: {
          products: [
            {
              slug: 'yoga-mat',
              name_ar: 'ar yoga-mat',
              name_en: 'en yoga-mat',
              category: 'sports',
              price_egp: 100,
              in_stock: true,
            },
            expect.objectContaining({ slug: 'old-mat', in_stock: false }),
          ],
        },
      });
      expect(context.lastOffered).toEqual(['yoga-mat', 'old-mat']);
      expect(context.calls).toBe(1);
    });

    it('audits the call with its validated arguments and a one-line summary', async () => {
      const { tools, repository, context } = setup();

      await tools.run({ name: 'search_products', args: { query: 'mat', limit: 2 } }, context);

      expect(repository.recordToolCall).toHaveBeenCalledWith({
        conversationId: 'c1',
        name: 'search_products',
        args: { query: 'mat', limit: 2 },
        resultSummary: '2 products',
        latencyMs: expect.any(Number) as number,
      });
    });

    it.each([
      ['a limit over 6', { query: 'mat', limit: 7 }],
      ['an empty query', { query: '  ' }],
      ['an unknown key', { query: 'mat', price: 1 }],
      ['a string price', { query: 'mat', maxPrice: '500' }],
      ['no arguments', undefined],
    ])('rejects %s without searching, and audits the rejection', async (_label, args) => {
      const { tools, search, repository, context } = setup();

      const result = await tools.run({ name: 'search_products', args }, context);

      expect(result.response).toMatchObject({ error: 'invalid_arguments' });
      expect(search.search).not.toHaveBeenCalled();
      expect(repository.recordToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          resultSummary: 'rejected: invalid arguments',
          args: { rejected: args === undefined ? 'undefined' : JSON.stringify(args) },
        }),
      );
    });
  });

  describe('get_product', () => {
    it('returns the product with its description inside a data block', async () => {
      const { tools, repository, context } = setup();

      const result = await tools.run({ name: 'get_product', args: { slug: 'yoga-mat' } }, context);

      expect(repository.findActiveProduct).toHaveBeenCalledWith('yoga-mat');
      expect(result.response).toEqual({
        slug: 'yoga-mat',
        name_ar: 'مات يوجا',
        name_en: 'Yoga mat',
        category: 'sports',
        price_egp: 450,
        compare_at_price_egp: 600,
        stock: 'low_stock',
        units_left: 3,
        description: '<<<PRODUCT_DATA\nA light mat\nPRODUCT_DATA>>>',
      });
      expect(context.lastOffered).toEqual(['yoga-mat']);
    });

    it('gives the Arabic description to an Arabic conversation, shortened', async () => {
      const { tools, repository, context } = setup();
      repository.findActiveProduct.mockResolvedValue(
        product({ descriptionAr: 'ا'.repeat(DESCRIPTION_MAX_CHARS + 50) }),
      );
      context.locale = 'ar';

      const result = await tools.run({ name: 'get_product', args: { slug: 'yoga-mat' } }, context);

      const description = result.response.description as string;
      expect(description).toContain('ا'.repeat(DESCRIPTION_MAX_CHARS - 1) + '…');
      expect(description).not.toContain('ا'.repeat(DESCRIPTION_MAX_CHARS + 1));
    });

    it('says not found for an unknown or hidden product', async () => {
      const { tools, repository, context } = setup();
      repository.findActiveProduct.mockResolvedValue(null);

      const result = await tools.run({ name: 'get_product', args: { slug: 'gone' } }, context);

      expect(result.response).toEqual({ error: 'product_not_found' });
      expect(context.lastOffered).toEqual([]);
    });

    it('rejects a slug that is not a slug', async () => {
      const { tools, context } = setup();
      const result = await tools.run(
        { name: 'get_product', args: { slug: 'DROP TABLE' } },
        context,
      );
      expect(result.response).toMatchObject({ error: 'invalid_arguments' });
    });
  });

  describe('propose_add_to_cart', () => {
    it('creates a pending action on this cart that expires in 10 minutes, and nothing else', async () => {
      const { tools, repository, context } = setup();

      const result = await tools.run(
        { name: 'propose_add_to_cart', args: { slug: 'yoga-mat', quantity: 2 } },
        context,
      );

      expect(repository.createAddToCartAction).toHaveBeenCalledWith({
        cartId: 'cart-1',
        conversationId: 'c1',
        productId: 'p1',
        quantity: 2,
        expiresAt: new Date('2026-12-17T10:10:00.000Z'),
      });
      expect(result.response).toMatchObject({ proposed: true, slug: 'yoga-mat', quantity: 2 });
      expect(context.proposedActionId).toBe('a1');
    });

    it.each([
      ['10 units', { slug: 'yoga-mat', quantity: 10 }],
      ['0 units', { slug: 'yoga-mat', quantity: 0 }],
      ['half a unit', { slug: 'yoga-mat', quantity: 1.5 }],
      ['a price', { slug: 'yoga-mat', quantity: 1, price: 1 }],
      ['no quantity', { slug: 'yoga-mat' }],
    ])('rejects %s and proposes nothing', async (_label, args) => {
      const { tools, repository, context } = setup();

      const result = await tools.run({ name: 'propose_add_to_cart', args }, context);

      expect(result.response).toMatchObject({ error: 'invalid_arguments' });
      expect(repository.createAddToCartAction).not.toHaveBeenCalled();
    });

    it('allows one proposal per message', async () => {
      const { tools, repository, context } = setup();
      const call = { name: 'propose_add_to_cart', args: { slug: 'yoga-mat', quantity: 1 } };

      await tools.run(call, context);
      const second = await tools.run(call, context);

      expect(second.response).toEqual({ error: 'one_proposal_per_message' });
      expect(repository.createAddToCartAction).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['an unknown product', null, { error: 'product_not_found' }],
      ['a sold-out product', product({ stock: 0 }), { error: 'out_of_stock' }],
      ['more units than are left', product({ stock: 1 }), { error: 'not_enough_stock' }],
    ])('refuses %s', async (_label, found, expected) => {
      const { tools, repository, context } = setup();
      repository.findActiveProduct.mockResolvedValue(found);

      const result = await tools.run(
        { name: 'propose_add_to_cart', args: { slug: 'yoga-mat', quantity: 2 } },
        context,
      );

      expect(result.response).toEqual(expected);
      expect(repository.createAddToCartAction).not.toHaveBeenCalled();
      expect(context.proposedActionId).toBeUndefined();
    });
  });

  it('refuses a tool outside the allow-list and audits it', async () => {
    const { tools, repository, context } = setup();

    const result = await tools.run({ name: 'set_price', args: { price: 1 } }, context);

    expect(result).toEqual({ name: 'set_price', response: { error: 'unknown_tool' } });
    expect(repository.recordToolCall).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'set_price',
        args: { rejected: '{"price":1}' },
        resultSummary: 'rejected: unknown tool',
      }),
    );
  });

  it('audits unserializable arguments without failing', async () => {
    const { tools, repository, context } = setup();
    const args: Record<string, unknown> = {};
    args.self = args;

    await tools.run({ name: 'get_product', args }, context);

    expect(repository.recordToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ args: { rejected: '[unserializable]' } }),
    );
  });
});
