import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';

import {
  ASSISTANT_RATE_LIMIT,
  ASSISTANT_RATE_WINDOW_MINUTES,
  ASSISTANT_REPLY_PRODUCTS_MAX,
  type AssistantMessageInput,
  type AssistantMessageResponse,
  type AssistantReply,
  ErrorCode,
  type PendingAssistantAction,
} from '@dukkan/shared';

import { CartService, type Shopper } from '../cart/cart.service';
import { toProductSummary } from '../catalog/product-mappers';
import { RateLimitRepository } from '../common/throttler/rate-limit.repository';
import { Clock } from '../common/time/clock';
import { AppConfigService } from '../config/app-config.service';
import { AssistantAgent, AssistantUnavailableError } from './assistant.agent';
import { displayText, FALLBACK, markedSlugs } from './assistant.prompt';
import { AssistantRepository, type ConversationRecord } from './assistant.repository';

/** Messages of history the model gets with each new message. */
export const HISTORY_LIMIT = 10;
/** Longest reply text the shopper is shown, whatever the model wrote. */
export const REPLY_MAX_CHARS = 2_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The message's answer plus what the guest cookie should become (see `CartResult`). */
export interface AssistantMessageResult {
  response: AssistantMessageResponse;
  guestCartId?: string | null;
}

/** 503 with a friendly message: the assistant is off, the rest of the store keeps working. */
export function assistantUnavailable(): HttpException {
  return new HttpException(
    {
      code: ErrorCode.ASSISTANT_UNAVAILABLE,
      message: 'The shopping assistant is taking a break. You can still search and shop as usual.',
    },
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

/**
 * One shopper message: rate limits, the conversation (tied to the shopper's cart), the agent
 * loop, then a reply whose product cards and proposal are rebuilt from the database.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    private readonly agent: AssistantAgent,
    private readonly repository: AssistantRepository,
    private readonly carts: CartService,
    private readonly limits: RateLimitRepository,
    private readonly config: AppConfigService,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws HttpException 429 `RATE_LIMITED` past 15 messages in 10 minutes for this cart.
   * @throws HttpException 503 `ASSISTANT_UNAVAILABLE` past the daily cap, or when the model is
   * down, slow or not configured.
   */
  async message(shopper: Shopper, input: AssistantMessageInput): Promise<AssistantMessageResult> {
    const cart = await this.carts.ensureCart(shopper);
    await this.checkLimits(cart.cartId);
    const conversation = await this.conversationFor(shopper, cart.cartId, input.conversationId);
    const history = await this.repository.recentMessages(conversation.id, HISTORY_LIMIT);

    const started = performance.now();
    let output;
    try {
      output = await this.agent.run({
        conversationId: conversation.id,
        cartId: cart.cartId,
        locale: input.locale,
        history,
        text: input.text,
        contextProductSlug: input.contextProductSlug,
      });
    } catch (error) {
      if (error instanceof AssistantUnavailableError) {
        // The reason is a short code (LLM_TIMEOUT, LLM_RATE_LIMITED…): no prompt, no shopper text.
        this.logger.warn(
          {
            conversationId: conversation.id,
            reason: error.reason,
            upstreamHttp: error.upstream.status,
            upstreamStatus: error.upstream.word,
            model: this.agent.model,
          },
          'assistant down',
        );
        throw assistantUnavailable();
      }
      throw error;
    }
    this.logger.log(
      {
        conversationId: conversation.id,
        rounds: output.rounds,
        proposed: output.proposedActionId !== undefined,
        ms: Math.round(performance.now() - started),
      },
      'assistant replied',
    );

    const reply = await this.buildReply(output.text, output.lastOffered, output.proposedActionId);
    if (reply.text === '') reply.text = FALLBACK.onlyCards[input.locale];
    await this.repository.saveExchange(conversation.id, input.text, output.text, this.clock.now());
    return {
      response: { conversationId: conversation.id, reply },
      ...(cart.guestCartId === undefined ? {} : { guestCartId: cart.guestCartId }),
    };
  }

  /**
   * 15 messages per 10 minutes per cart, then a global daily cap: each message can cost several
   * model calls, so a script hammering the endpoint (or many fresh guest carts) cannot run up
   * the bill. Counted before the model is called.
   */
  private async checkLimits(cartId: string): Promise<void> {
    const perCart = await this.limits.hit(
      `assistant:cart:${cartId}`,
      ASSISTANT_RATE_WINDOW_MINUTES * 60_000,
    );
    if (perCart.hits > ASSISTANT_RATE_LIMIT) {
      throw new HttpException(
        {
          code: ErrorCode.RATE_LIMITED,
          message: 'Too many messages. Please wait a few minutes and try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const daily = await this.limits.hit('assistant:daily', DAY_MS);
    if (daily.hits > this.config.get('ASSISTANT_DAILY_CAP')) {
      this.logger.warn('assistant daily cap reached');
      throw assistantUnavailable();
    }
  }

  /**
   * The conversation to continue, if it is this shopper's (same cart, or same account);
   * otherwise a new one. An id from someone else's conversation never reveals or joins it.
   */
  private async conversationFor(
    shopper: Shopper,
    cartId: string,
    conversationId: string | undefined,
  ): Promise<ConversationRecord> {
    if (conversationId !== undefined) {
      const existing = await this.repository.findConversation(conversationId);
      const ownsIt =
        existing !== null &&
        (existing.cartId === cartId ||
          (shopper.userId !== undefined && existing.userId === shopper.userId));
      if (ownsIt) return existing;
    }
    return this.repository.createConversation(cartId, shopper.userId);
  }

  /**
   * Prompt-injection and hallucination defence: the model only names products (`[[slug]]`).
   * Each card is looked up again here, so it exists, is active and shows the database's name,
   * price and stock, never anything the model wrote. Unknown or hidden slugs are dropped.
   */
  private async buildReply(
    modelText: string,
    lastOffered: readonly string[],
    proposedActionId: string | undefined,
  ): Promise<AssistantReply> {
    const marked = markedSlugs(modelText);
    const slugs = (marked.length > 0 ? marked : lastOffered).slice(0, ASSISTANT_REPLY_PRODUCTS_MAX);
    const products = (await this.repository.findActiveSummaries(slugs)).map(toProductSummary);
    const reply: AssistantReply = { text: displayText(modelText).slice(0, REPLY_MAX_CHARS) };
    if (products.length > 0) reply.products = products;
    if (proposedActionId !== undefined) {
      const pendingAction = await this.pendingActionView(proposedActionId);
      if (pendingAction !== null) reply.pendingAction = pendingAction;
    }
    return reply;
  }

  private async pendingActionView(id: string): Promise<PendingAssistantAction | null> {
    const action = await this.repository.findAction(id);
    if (action === null) return null;
    const [product] = await this.repository.findActiveSummariesById([action.productId]);
    if (product === undefined) return null;
    return {
      id: action.id,
      type: 'ADD_TO_CART',
      product: toProductSummary(product),
      quantity: action.quantity,
      expiresAt: action.expiresAt.toISOString(),
    };
  }
}
