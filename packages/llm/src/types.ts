import type { z } from 'zod';

export interface LlmRequest<T> {
  /** Which prompt this is, such as `read_message`. */
  task: string;
  /** Instructions that are the same for every call, so the provider can cache them. */
  system: string;
  /** What changes from call to call. Personal details must already be masked. */
  input: string;
  schema: z.ZodType<T>;
}

/** Why there is no answer. The caller carries on with the rules. */
export type LlmFailure = 'off' | 'timeout' | 'refused' | 'unusable' | 'busy' | 'bad_key' | 'unavailable';

export type LlmResult<T> = { ok: true; value: T; costPaise: number } | { ok: false; reason: LlmFailure; costPaise: number };

export interface LlmProvider {
  readonly name: 'mock' | 'anthropic';
  /** Never throws. An answer always matches the schema. */
  ask<T>(request: LlmRequest<T>): Promise<LlmResult<T>>;
}
