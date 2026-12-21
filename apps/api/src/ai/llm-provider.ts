/** A tool the model may call: its name, what it is for, and its arguments as JSON Schema. */
export interface LlmToolDeclaration {
  name: string;
  description: string;
  /** JSON Schema (the OpenAPI subset Gemini accepts) of the arguments object. */
  parameters: Record<string, unknown>;
}

/** One tool call the model asked for. `args` is unvalidated: the caller checks it. */
export interface LlmToolCall {
  name: string;
  args: unknown;
}

/** One tool's answer, sent back to the model on the next round. */
export interface LlmToolResult {
  name: string;
  response: Record<string, unknown>;
}

/**
 * A conversation turn. `model` turns may carry `raw`: the provider's own representation of that
 * turn (Gemini's parts, including thought signatures), sent back unchanged on the next round.
 */
export type LlmMessage =
  | { role: 'user'; text: string }
  | { role: 'model'; text?: string | undefined; toolCalls?: LlmToolCall[]; raw?: unknown }
  | { role: 'tool'; results: LlmToolResult[] };

export interface LlmRequest {
  system: string;
  messages: readonly LlmMessage[];
  tools: readonly LlmToolDeclaration[];
  temperature: number;
  /** Caps the reply so a runaway answer costs little. */
  maxOutputTokens: number;
}

/** What the model answered: some text, some tool calls, or both. */
export interface LlmTurn {
  text?: string | undefined;
  toolCalls: LlmToolCall[];
  /** Provider-specific representation, echoed back as `raw` of the `model` message. */
  raw?: unknown;
}

export interface GenerateOptions {
  /** Stops the call (and any retry still to come) when it aborts. */
  signal?: AbortSignal | undefined;
}

/** Why a model call failed, as a short machine code safe to log (no key, prompt or body). */
export type LlmErrorCode =
  | 'LLM_DISABLED'
  | 'LLM_RATE_LIMITED'
  | 'LLM_UPSTREAM_ERROR'
  | 'LLM_REJECTED'
  | 'LLM_TIMEOUT'
  | 'LLM_BAD_RESPONSE';

export class LlmError extends Error {
  constructor(
    readonly code: LlmErrorCode,
    readonly status?: number,
    /**
     * The provider's own error status word (Gemini: `RESOURCE_EXHAUSTED`, `NOT_FOUND`…), kept
     * only when it is a bare upper-case word, so no message text or input reaches a log.
     */
    readonly upstreamStatus?: string,
  ) {
    super(status === undefined ? code : `${code} (HTTP ${status})`);
    this.name = 'LlmError';
  }
}

/**
 * A chat model with tool calling. An abstract class so it can be the Nest injection token;
 * ai.providers.ts picks Gemini or the fake from config. Tests always use `FakeAiProvider`.
 */
export abstract class LlmProvider {
  abstract readonly model: string;

  /**
   * One model round.
   *
   * @throws LlmError when the provider is not configured or the call fails (`LLM_TIMEOUT` once
   * `options.signal` aborts).
   */
  abstract generate(request: LlmRequest, options?: GenerateOptions): Promise<LlmTurn>;
}
