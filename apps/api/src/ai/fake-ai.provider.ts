import {
  type GenerateOptions,
  LlmError,
  LlmProvider,
  type LlmRequest,
  type LlmTurn,
} from './llm-provider';

/**
 * One scripted model round: a fixed answer, an error to throw (e.g. `LlmError('LLM_UPSTREAM_ERROR')`
 * for "Gemini is down"), or a function of the request (to answer from what the tools returned).
 */
export type FakeAiStep = LlmTurn | Error | ((request: LlmRequest) => LlmTurn);

/**
 * Deterministic stand-in for the chat model (Standards §7: no real AI in tests). Tests give it a
 * script, one step per model round, and read back every request it received. With no script
 * left it answers with `fallback` (local development and E2E use a rule-based shop helper), or
 * fails loudly so a test that under-scripts the model cannot pass by accident.
 */
export class FakeAiProvider extends LlmProvider {
  readonly model = 'fake-scripted';
  /** Every request, in order, copied when received (later rounds do not change earlier ones). */
  readonly requests: LlmRequest[] = [];
  private steps: FakeAiStep[];

  constructor(
    script: readonly FakeAiStep[] = [],
    private readonly fallback?: (request: LlmRequest) => LlmTurn,
  ) {
    super();
    this.steps = [...script];
  }

  /** Replaces what is left of the script and forgets earlier requests (one app, many tests). */
  reset(script: readonly FakeAiStep[] = []): void {
    this.steps = [...script];
    this.requests.length = 0;
  }

  /** Steps not used yet: a test can assert the model was asked exactly as often as scripted. */
  get remaining(): number {
    return this.steps.length;
  }

  generate(request: LlmRequest, options: GenerateOptions = {}): Promise<LlmTurn> {
    this.requests.push({ ...request, messages: [...request.messages] });
    if (options.signal?.aborted === true) return Promise.reject(new LlmError('LLM_TIMEOUT'));
    const step = this.steps.shift();
    if (step === undefined) {
      if (this.fallback !== undefined) return Promise.resolve(this.fallback(request));
      return Promise.reject(new Error('FakeAiProvider: the script ran out'));
    }
    if (step instanceof Error) return Promise.reject(step);
    try {
      return Promise.resolve(typeof step === 'function' ? step(request) : step);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
