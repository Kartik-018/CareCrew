import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AI_MODELS, type AiModel } from '@carecrew/config';
import type { LlmFailure, LlmProvider, LlmRequest, LlmResult } from './types';

export interface AnthropicSettings {
  apiKey: string;
  model: AiModel;
  /** Used only to estimate the cost in rupees. */
  usdToInr: number;
  /** How long one attempt may take. A second attempt is made after a timeout or a server error. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

type Usage = Pick<Anthropic.Beta.BetaUsage, 'input_tokens' | 'output_tokens' | 'cache_read_input_tokens' | 'cache_creation_input_tokens'>;

const TIMEOUT_MS = 8_000;
const RETRIES = 1;
/** Room for the model's own thinking, which counts as output, and a small form. */
const MAX_TOKENS = 3_000;
/** Saving a prompt in the cache costs a quarter more than reading it as normal input. */
const CACHE_WRITE = 1.25;

/** Estimated cost in paise, with fractions, because one call costs only a few paise. */
export function costInPaise(model: AiModel, usage: Usage, usdToInr: number): number {
  const price = AI_MODELS[model];
  const dollars =
    (usage.input_tokens * price.input +
      (usage.cache_creation_input_tokens ?? 0) * price.input * CACHE_WRITE +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      usage.output_tokens * price.output) /
    1_000_000;
  return Math.round(dollars * usdToInr * 100 * 100) / 100;
}

function reasonFor(error: unknown): LlmFailure {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'timeout';
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return 'bad_key';
  if (error instanceof Anthropic.RateLimitError) return 'busy';
  if (error instanceof Anthropic.APIError) return 'unavailable';
  // The SDK throws other errors when the answer is not complete JSON or does not fit the schema.
  return 'unusable';
}

/** Asks Claude to fill in a small form. The answer is checked against the schema before anyone sees it. */
export class AnthropicLlmProvider implements LlmProvider {
  readonly name = 'anthropic';
  readonly #client: Anthropic;
  readonly #settings: AnthropicSettings;

  constructor(settings: AnthropicSettings) {
    this.#settings = settings;
    this.#client = new Anthropic({ apiKey: settings.apiKey, fetch: settings.fetch, timeout: settings.timeoutMs ?? TIMEOUT_MS, maxRetries: RETRIES });
  }

  async ask<T>({ system, input, schema }: LlmRequest<T>): Promise<LlmResult<T>> {
    const { model, usdToInr } = this.#settings;
    let costPaise = 0;
    try {
      const response = await this.#client.beta.messages.parse({
        model,
        max_tokens: MAX_TOKENS,
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: input }],
        output_config: { format: betaZodOutputFormat(schema), effort: 'low' },
        // If the model declines a message, the API asks another Claude model in the same call.
        ...(AI_MODELS[model].fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      });
      costPaise = costInPaise(model, response.usage, usdToInr);
      if (response.stop_reason === 'refusal') return { ok: false, reason: 'refused', costPaise };
      const answer = response.stop_reason === 'end_turn' ? schema.safeParse(response.parsed_output) : undefined;
      return answer?.success ? { ok: true, value: answer.data, costPaise } : { ok: false, reason: 'unusable', costPaise };
    } catch (error) {
      return { ok: false, reason: reasonFor(error), costPaise };
    }
  }
}
