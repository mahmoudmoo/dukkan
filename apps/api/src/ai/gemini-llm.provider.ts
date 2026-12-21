import { GEMINI_API_BASE, type GeminiDeps } from './gemini-embedding.provider';
import {
  type GenerateOptions,
  LlmError,
  type LlmMessage,
  LlmProvider,
  type LlmRequest,
  type LlmToolCall,
  type LlmTurn,
} from './llm-provider';

/**
 * Google only serves the 2.5 models to keys that used them before, so a new key gets 404 on
 * `gemini-2.5-flash`: the assistant must run on a current Gemini 3 Flash model.
 */
export const GEMINI_CHAT_MODEL = 'gemini-3.8-flash';
/** A Gemini model id, as `GEMINI_CHAT_MODEL` in the env may override the default. */
export const GEMINI_MODEL_ID = /^gemini-[a-z0-9.-]{1,60}$/;
/**
 * Gemini 3 Flash cannot turn thinking off, and 3.8 refuses `minimal`: `low` keeps a round fast.
 * Thinking tokens count against `maxOutputTokens`, so the limit sent to Gemini is the caller's
 * reply budget plus this headroom; otherwise thinking alone could use it up and cut the reply.
 */
export const GEMINI_CHAT_THINKING_LEVEL = 'low';
export const GEMINI_CHAT_THINKING_HEADROOM_TOKENS = 2048;
/** One attempt may take this long; the caller's own deadline (20 s for the assistant) wins. */
export const GEMINI_CHAT_TIMEOUT_MS = 15_000;
/** Retries after the first attempt, for 429, 5xx, timeouts and network errors. */
export const GEMINI_CHAT_MAX_RETRIES = 3;
const BACKOFF_BASE_MS = 500;

const defaultDeps: GeminiDeps = {
  fetch: (input, init) => fetch(input, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
};

interface GeminiPart {
  text?: unknown;
  thought?: unknown;
  functionCall?: { name?: unknown; args?: unknown };
}

interface GenerateContentResponse {
  candidates?: { content?: { parts?: unknown } }[];
  promptFeedback?: { blockReason?: unknown };
}

/** Our conversation in Gemini's `contents` shape. Tool answers travel as a user turn. */
export function toGeminiContents(messages: readonly LlmMessage[]): unknown[] {
  return messages.map((message) => {
    switch (message.role) {
      case 'user':
        return { role: 'user', parts: [{ text: message.text }] };
      case 'tool':
        return {
          role: 'user',
          parts: message.results.map((result) => ({
            functionResponse: { name: result.name, response: result.response },
          })),
        };
      case 'model': {
        // The model's own parts go back unchanged: Gemini checks their thought signatures.
        if (Array.isArray(message.raw)) return { role: 'model', parts: message.raw as unknown[] };
        const parts: unknown[] = [];
        if (message.text !== undefined) parts.push({ text: message.text });
        for (const call of message.toolCalls ?? []) {
          parts.push({ functionCall: { name: call.name, args: call.args } });
        }
        return { role: 'model', parts };
      }
    }
  });
}

/**
 * Reads the first candidate. A prompt Gemini blocked (safety) has no candidate: that is an empty
 * turn, which the assistant answers with its polite fallback, not an outage.
 *
 * @throws LlmError `LLM_BAD_RESPONSE` when the body is not the documented shape.
 */
export function fromGeminiResponse(body: unknown): LlmTurn {
  const response = body as GenerateContentResponse | null;
  if (response === null || typeof response !== 'object') {
    throw new LlmError('LLM_BAD_RESPONSE');
  }
  const candidate = response.candidates?.[0];
  if (candidate === undefined) {
    if (response.promptFeedback?.blockReason !== undefined) return { toolCalls: [] };
    throw new LlmError('LLM_BAD_RESPONSE');
  }
  const parts = candidate.content?.parts ?? [];
  if (!Array.isArray(parts)) throw new LlmError('LLM_BAD_RESPONSE');
  const texts: string[] = [];
  const toolCalls: LlmToolCall[] = [];
  for (const part of parts as GeminiPart[]) {
    if (part.functionCall !== undefined) {
      if (typeof part.functionCall.name !== 'string') throw new LlmError('LLM_BAD_RESPONSE');
      toolCalls.push({ name: part.functionCall.name, args: part.functionCall.args ?? {} });
    } else if (typeof part.text === 'string' && part.thought !== true) {
      texts.push(part.text);
    }
  }
  const text = texts.join('').trim();
  return { text: text === '' ? undefined : text, toolCalls, raw: parts };
}

/**
 * Gemini's error status word from an error body (`{ error: { status: "RESOURCE_EXHAUSTED" } }`),
 * or undefined. Only a bare upper-case word is kept: the message may echo request content.
 */
export async function upstreamStatusOf(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: { status?: unknown } } | null;
    const word = body?.error?.status;
    return typeof word === 'string' && /^[A-Z_]{1,40}$/.test(word) ? word : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the next model in the list is worth trying: this one stayed busy or rate limited
 * after its retries, or Gemini does not serve it to this key (404).
 */
function worthAnotherModel(error: unknown): boolean {
  return (
    error instanceof LlmError &&
    (error.code === 'LLM_RATE_LIMITED' ||
      error.code === 'LLM_UPSTREAM_ERROR' ||
      (error.code === 'LLM_REJECTED' && error.status === 404))
  );
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof LlmError &&
    (error.code === 'LLM_RATE_LIMITED' ||
      error.code === 'LLM_UPSTREAM_ERROR' ||
      error.code === 'LLM_TIMEOUT')
  );
}

/**
 * Gemini chat with function calling through the REST `generateContent` endpoint. The key travels
 * in a header (never the URL, which reaches logs); thinking is kept low so a round answers in a
 * second or two; 429, 5xx and timeouts are retried with backoff and jitter, and a model that stays
 * busy hands over to the next one in the list, until the caller's signal aborts. The request's temperature is not sent: Google asks for the default (1.0) on
 * Gemini 3, where lower values can make the model loop.
 */
export class GeminiLlmProvider extends LlmProvider {
  /** The models to try, in order: the first, then each fallback when one is busy. */
  private readonly models: readonly string[];

  constructor(
    private readonly apiKey: string | undefined,
    private readonly deps: GeminiDeps = defaultDeps,
    models: string | readonly string[] = GEMINI_CHAT_MODEL,
  ) {
    super();
    this.models = typeof models === 'string' ? [models] : models;
    if (this.models.length === 0) this.models = [GEMINI_CHAT_MODEL];
  }

  /** The model list, for logs, like `gemini-3.1-flash-lite,gemini-3.8-flash`. */
  get model(): string {
    return this.models.join(',');
  }

  async generate(request: LlmRequest, options: GenerateOptions = {}): Promise<LlmTurn> {
    if (this.apiKey === undefined) throw new LlmError('LLM_DISABLED');
    const { signal } = options;
    let lastError: unknown;
    for (const model of this.models) {
      for (let retry = 0; ; retry += 1) {
        try {
          return await this.call(this.apiKey, model, request, signal);
        } catch (error) {
          // The caller gave up: no retry, whatever the error was.
          if (signal?.aborted === true) throw new LlmError('LLM_TIMEOUT');
          lastError = error;
          if (!isRetryable(error) || retry >= GEMINI_CHAT_MAX_RETRIES) break;
          const ceiling = BACKOFF_BASE_MS * 2 ** retry;
          await this.deps.sleep(Math.round(ceiling / 2 + this.deps.random() * (ceiling / 2)));
        }
      }
      // A busy, rate-limited or unserved model hands over to the next one; anything else stops.
      if (!worthAnotherModel(lastError)) throw lastError;
    }
    throw lastError;
  }

  private async call(
    apiKey: string,
    model: string,
    request: LlmRequest,
    signal: AbortSignal | undefined,
  ): Promise<LlmTurn> {
    const timeout = AbortSignal.timeout(GEMINI_CHAT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.deps.fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: toGeminiContents(request.messages),
          tools: [{ functionDeclarations: request.tools }],
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          generationConfig: {
            maxOutputTokens: request.maxOutputTokens + GEMINI_CHAT_THINKING_HEADROOM_TOKENS,
            thinkingConfig: { thinkingLevel: GEMINI_CHAT_THINKING_LEVEL },
          },
        }),
        signal: signal === undefined ? timeout : AbortSignal.any([timeout, signal]),
      });
    } catch {
      throw new LlmError('LLM_TIMEOUT');
    }
    if (!response.ok) {
      const upstream = await upstreamStatusOf(response);
      if (response.status === 429) throw new LlmError('LLM_RATE_LIMITED', 429, upstream);
      if (response.status >= 500) {
        throw new LlmError('LLM_UPSTREAM_ERROR', response.status, upstream);
      }
      // 400 (bad request), 401/403 (key invalid or not allowed), 404 (model not served to this
      // key): retrying would not help.
      throw new LlmError('LLM_REJECTED', response.status, upstream);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new LlmError('LLM_BAD_RESPONSE', response.status);
    }
    return fromGeminiResponse(body);
  }
}
