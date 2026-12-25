import type { LlmProvider, LlmRequest, LlmResult } from './types';

/**
 * Stands in for the AI when it is off, so every agent works with rules alone. It never pretends to be an AI:
 * without a scripted answer it says there is none.
 */
export class MockLlmProvider implements LlmProvider {
  readonly name = 'mock';
  readonly #answer: (request: { task: string; input: string }) => unknown;

  /** `answer` returns the scripted answer of a test, or undefined for none. */
  constructor(answer: (request: { task: string; input: string }) => unknown = () => undefined) {
    this.#answer = answer;
  }

  async ask<T>({ task, input, schema }: LlmRequest<T>): Promise<LlmResult<T>> {
    const answer = await this.#answer({ task, input });
    if (answer === undefined) return { ok: false, reason: 'off', costPaise: 0 };
    const checked = schema.safeParse(answer);
    return checked.success ? { ok: true, value: checked.data, costPaise: 0 } : { ok: false, reason: 'unusable', costPaise: 0 };
  }
}
