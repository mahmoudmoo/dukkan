import { Injectable } from '@nestjs/common';

import type { AssistantLocale } from '@dukkan/shared';

import { LlmError, type LlmMessage, LlmProvider, type LlmToolResult } from '../ai/llm-provider';
import { FALLBACK, shopperMessageBlock, SYSTEM_PROMPT } from './assistant.prompt';
import { AssistantTools, type ToolContext } from './assistant.tools';

import type { HistoryMessage } from './assistant.repository';

export const ASSISTANT_TEMPERATURE = 0.3;
/** Rounds of tool calls per shopper message; a model that wants more is stopped. */
export const MAX_TOOL_ROUNDS = 4;
/** Tool calls per shopper message, across rounds (Standards §10: at most 6). */
export const MAX_TOOL_CALLS = 6;
/** The whole message (every model round and tool) must finish within this. */
export const ASSISTANT_TIMEOUT_MS = 20_000;
export const MAX_OUTPUT_TOKENS = 600;

/** The model is down, slow, refused the call or is not configured: the shopper gets a 503. */
export class AssistantUnavailableError extends Error {
  constructor(
    readonly reason: string,
    /** The model's HTTP status and its own status word, when it answered with an error. */
    readonly upstream: { status?: number | undefined; word?: string | undefined } = {},
  ) {
    super(`assistant unavailable: ${reason}`);
    this.name = 'AssistantUnavailableError';
  }
}

export interface AgentInput {
  conversationId: string;
  cartId: string;
  locale: AssistantLocale;
  /** Earlier messages of the conversation, oldest first. */
  history: readonly HistoryMessage[];
  text: string;
  contextProductSlug?: string | undefined;
  /** Aborts the run; defaults to a 20 s deadline. */
  signal?: AbortSignal;
}

export interface AgentOutput {
  /** The model's reply as written, card markers included (stored as the conversation history). */
  text: string;
  /** Products from the latest tool that returned some: the cards when the model marks none. */
  lastOffered: string[];
  proposedActionId?: string;
  /** Model rounds used, for the logs. */
  rounds: number;
}

/**
 * The tool-calling loop: ask the model, run the tools it calls (each audited), hand back their
 * results, until it answers in words. Bounded three ways so a confused or manipulated model
 * cannot run up cost or time: {@link MAX_TOOL_ROUNDS} rounds, {@link MAX_TOOL_CALLS} calls and
 * {@link ASSISTANT_TIMEOUT_MS} overall.
 */
@Injectable()
export class AssistantAgent {
  constructor(
    private readonly llm: LlmProvider,
    private readonly tools: AssistantTools,
  ) {}

  /** The chat model's id, for logs. */
  get model(): string {
    return this.llm.model;
  }

  /** @throws AssistantUnavailableError when a model call fails or the deadline passes. */
  async run(input: AgentInput): Promise<AgentOutput> {
    const signal = input.signal ?? AbortSignal.timeout(ASSISTANT_TIMEOUT_MS);
    const context: ToolContext = {
      conversationId: input.conversationId,
      cartId: input.cartId,
      locale: input.locale,
      lastOffered: [],
      calls: 0,
    };
    const messages: LlmMessage[] = [
      ...input.history.map((message): LlmMessage =>
        message.role === 'USER'
          ? { role: 'user', text: message.content }
          : { role: 'model', text: message.content },
      ),
      {
        role: 'user',
        text: shopperMessageBlock(input.text, input.locale, input.contextProductSlug),
      },
    ];

    for (let round = 0; ; round += 1) {
      const turn = await this.ask(messages, signal);
      if (turn.toolCalls.length === 0) {
        return this.finish(turn.text ?? FALLBACK.noAnswer[input.locale], context, round + 1);
      }
      if (round >= MAX_TOOL_ROUNDS) {
        return this.finish(FALLBACK.tooManySteps[input.locale], context, round + 1);
      }
      messages.push({ role: 'model', text: turn.text, toolCalls: turn.toolCalls, raw: turn.raw });
      const results: LlmToolResult[] = [];
      // Sequential on purpose: a proposal must see the products found just before it.
      for (const call of turn.toolCalls) {
        if (context.calls >= MAX_TOOL_CALLS) {
          // Every call still gets an answer: Gemini expects one result per function call.
          results.push({ name: call.name, response: { error: 'tool_call_limit_reached' } });
          continue;
        }
        if (signal.aborted) throw new AssistantUnavailableError('LLM_TIMEOUT');
        results.push(await this.tools.run(call, context));
      }
      messages.push({ role: 'tool', results });
    }
  }

  private async ask(messages: readonly LlmMessage[], signal: AbortSignal) {
    try {
      return await this.llm.generate(
        {
          system: SYSTEM_PROMPT,
          messages,
          tools: this.tools.declarations,
          temperature: ASSISTANT_TEMPERATURE,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
        { signal },
      );
    } catch (error) {
      if (error instanceof LlmError) {
        throw new AssistantUnavailableError(error.code, {
          status: error.status,
          word: error.upstreamStatus,
        });
      }
      throw error;
    }
  }

  private finish(text: string, context: ToolContext, rounds: number): AgentOutput {
    return {
      text,
      lastOffered: context.lastOffered,
      rounds,
      ...(context.proposedActionId === undefined
        ? {}
        : { proposedActionId: context.proposedActionId }),
    };
  }
}
