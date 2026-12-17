import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import {
  ASSISTANT_ACTION_TTL_MINUTES,
  ASSISTANT_PROPOSE_MAX_QUANTITY,
  ASSISTANT_REPLY_PRODUCTS_MAX,
  type AssistantLocale,
  PRICE_MAX_EGP,
  PRICE_MIN_EGP,
  SEARCH_QUERY_MAX_LENGTH,
  SlugSchema,
  stockStateOf,
} from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import { SearchService } from '../search/search.service';
import { productDataBlock } from './assistant.prompt';
import { AssistantRepository } from './assistant.repository';

import type { LlmToolCall, LlmToolDeclaration, LlmToolResult } from '../ai/llm-provider';
import type { Prisma } from '../generated/prisma/client';

/** How much of a product description the model gets: enough to answer, little to inject. */
export const DESCRIPTION_MAX_CHARS = 400;
/** Most characters of rejected arguments kept in the audit log. */
const AUDIT_ARGS_MAX_CHARS = 500;
const SUMMARY_MAX_CHARS = 200;

/**
 * Arguments of each tool. `z.strictObject`: an unknown key or a wrong type is rejected and the
 * model is told so; arguments are never "fixed" (Standards §10).
 */
export const SearchProductsArgsSchema = z.strictObject({
  query: z.string().trim().min(1).max(SEARCH_QUERY_MAX_LENGTH),
  category: SlugSchema.optional(),
  maxPrice: z.number().int().min(PRICE_MIN_EGP).max(PRICE_MAX_EGP).optional(),
  limit: z.number().int().min(1).max(ASSISTANT_REPLY_PRODUCTS_MAX).default(4),
});
export const GetProductArgsSchema = z.strictObject({ slug: SlugSchema });
export const ProposeAddToCartArgsSchema = z.strictObject({
  slug: SlugSchema,
  quantity: z.number().int().min(1).max(ASSISTANT_PROPOSE_MAX_QUANTITY),
});

export const TOOL_DECLARATIONS: readonly LlmToolDeclaration[] = [
  {
    name: 'search_products',
    description:
      'Searches the Dukkan catalog by meaning and words, in Arabic or English. Returns up to 6 products with their real prices.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'What the shopper is looking for.' },
        category: { type: 'string', description: 'Optional category key, e.g. "sports".' },
        maxPrice: { type: 'integer', description: 'Optional highest price in EGP.' },
        limit: { type: 'integer', description: 'How many products, 1 to 6. Default 4.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_product',
    description: 'Reads one product by slug: name, price, stock and a short description.',
    parameters: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'The product slug from a search.' } },
      required: ['slug'],
    },
  },
  {
    name: 'propose_add_to_cart',
    description:
      'Prepares adding a product to the cart, for the shopper to confirm. Does not change the cart. Use only when the shopper asks to add or buy; quantity 1 to 3; once per message.',
    parameters: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'The product slug from a search.' },
        quantity: { type: 'integer', description: 'Units, 1 to 3.' },
      },
      required: ['slug', 'quantity'],
    },
  },
];

/** What one message's tools have done so far; the agent reads it to build the reply. */
export interface ToolContext {
  conversationId: string;
  cartId: string;
  locale: AssistantLocale;
  /** Slugs from the latest tool that returned products: the cards when the model marks none. */
  lastOffered: string[];
  /** The proposal made in this message, if any (one at most). */
  proposedActionId?: string;
  /** Tool calls run in this message. */
  calls: number;
}

interface ToolOutcome {
  response: Record<string, unknown>;
  /** One line for the audit log, never the full result. */
  summary: string;
  /** Validated arguments, stored in the audit log. */
  args: Prisma.InputJsonValue;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Raw arguments as audit text (`JSON.stringify(undefined)` would be undefined, not text). */
function serialize(raw: unknown): string {
  if (raw === undefined) return 'undefined';
  try {
    return truncate(JSON.stringify(raw), AUDIT_ARGS_MAX_CHARS);
  } catch {
    return '[unserializable]';
  }
}

function rejected(name: string, raw: unknown, issues: z.core.$ZodIssue[]): ToolOutcome {
  return {
    response: {
      error: 'invalid_arguments',
      detail: issues.map((issue) => `${issue.path.join('.') || name}: ${issue.message}`),
    },
    summary: 'rejected: invalid arguments',
    args: { rejected: serialize(raw) },
  };
}

/**
 * The fixed allow-list of tools the model may call. They run as the current shopper: public
 * catalog data, and proposals on that shopper's own cart only. The only write is a
 * `PendingAssistantAction`; the cart itself changes only when the shopper confirms (Standards §10).
 * Every call is audited in `AssistantToolCall`, rejected ones included.
 */
@Injectable()
export class AssistantTools {
  readonly declarations = TOOL_DECLARATIONS;

  constructor(
    private readonly search: SearchService,
    private readonly repository: AssistantRepository,
    private readonly clock: Clock,
  ) {}

  /** Runs one call and audits it. A model mistake becomes an error result, never an exception. */
  async run(call: LlmToolCall, context: ToolContext): Promise<LlmToolResult> {
    const started = performance.now();
    context.calls += 1;
    const outcome = await this.dispatch(call, context);
    await this.repository.recordToolCall({
      conversationId: context.conversationId,
      name: truncate(call.name, 64),
      args: outcome.args,
      resultSummary: truncate(outcome.summary, SUMMARY_MAX_CHARS),
      latencyMs: Math.round(performance.now() - started),
    });
    return { name: call.name, response: outcome.response };
  }

  private dispatch(call: LlmToolCall, context: ToolContext): Promise<ToolOutcome> {
    switch (call.name) {
      case 'search_products':
        return this.searchProducts(call.args, context);
      case 'get_product':
        return this.getProduct(call.args, context);
      case 'propose_add_to_cart':
        return this.proposeAddToCart(call.args, context);
      default:
        return Promise.resolve({
          response: { error: 'unknown_tool' },
          summary: 'rejected: unknown tool',
          args: { rejected: serialize(call.args) },
        });
    }
  }

  private async searchProducts(raw: unknown, context: ToolContext): Promise<ToolOutcome> {
    const parsed = SearchProductsArgsSchema.safeParse(raw);
    if (!parsed.success) return rejected('search_products', raw, parsed.error.issues);
    const args = parsed.data;
    const { results } = await this.search.search({
      q: args.query,
      limit: args.limit,
      ...(args.category === undefined ? {} : { category: args.category }),
      ...(args.maxPrice === undefined ? {} : { maxPrice: args.maxPrice }),
    });
    context.lastOffered = results.map(({ product }) => product.slug);
    return {
      response: {
        products: results.map(({ product }) => ({
          slug: product.slug,
          name_ar: product.nameAr,
          name_en: product.nameEn,
          category: product.categoryKey,
          price_egp: product.priceEgp,
          in_stock: product.stockState !== 'out_of_stock',
        })),
      },
      summary: `${results.length} products`,
      args,
    };
  }

  private async getProduct(raw: unknown, context: ToolContext): Promise<ToolOutcome> {
    const parsed = GetProductArgsSchema.safeParse(raw);
    if (!parsed.success) return rejected('get_product', raw, parsed.error.issues);
    const args = parsed.data;
    const product = await this.repository.findActiveProduct(args.slug);
    if (product === null) {
      return { response: { error: 'product_not_found' }, summary: 'not found', args };
    }
    context.lastOffered = [product.slug];
    const description = context.locale === 'ar' ? product.descriptionAr : product.descriptionEn;
    const stock = stockStateOf(product.stock);
    return {
      response: {
        slug: product.slug,
        name_ar: product.nameAr,
        name_en: product.nameEn,
        category: product.categoryKey,
        price_egp: product.priceEgp,
        compare_at_price_egp: product.compareAtPriceEgp,
        stock: stock.stockState,
        units_left: stock.stockLeft,
        // Prompt-injection defence: admin-written text reaches the model only inside a data block.
        description: productDataBlock(truncate(description, DESCRIPTION_MAX_CHARS)),
      },
      summary: `found ${product.slug}`,
      args,
    };
  }

  /**
   * The model's only write. It creates a `PENDING` action on this shopper's cart that expires in
   * 10 minutes and touches nothing else: a model talked into "adding" something (by the shopper
   * or by injected product text) can at most show a card the shopper still has to confirm.
   * Bounded to 1–3 units and one proposal per message, so "add 10 of everything" goes nowhere.
   */
  private async proposeAddToCart(raw: unknown, context: ToolContext): Promise<ToolOutcome> {
    const parsed = ProposeAddToCartArgsSchema.safeParse(raw);
    if (!parsed.success) return rejected('propose_add_to_cart', raw, parsed.error.issues);
    const args = parsed.data;
    if (context.proposedActionId !== undefined) {
      return {
        response: { error: 'one_proposal_per_message' },
        summary: 'rejected: second proposal',
        args,
      };
    }
    const product = await this.repository.findActiveProduct(args.slug);
    if (product === null) {
      return { response: { error: 'product_not_found' }, summary: 'not found', args };
    }
    if (product.stock < args.quantity) {
      return {
        response: { error: product.stock === 0 ? 'out_of_stock' : 'not_enough_stock' },
        summary: 'rejected: stock',
        args,
      };
    }
    const action = await this.repository.createAddToCartAction({
      cartId: context.cartId,
      conversationId: context.conversationId,
      productId: product.id,
      quantity: args.quantity,
      expiresAt: new Date(this.clock.now().getTime() + ASSISTANT_ACTION_TTL_MINUTES * 60_000),
    });
    context.proposedActionId = action.id;
    return {
      response: {
        proposed: true,
        slug: product.slug,
        quantity: args.quantity,
        note: 'Not in the cart yet. The shopper sees a card and must tap Confirm.',
      },
      summary: `proposed ${args.quantity} x ${product.slug}`,
      args,
    };
  }
}
