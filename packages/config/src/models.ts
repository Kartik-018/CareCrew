/**
 * AI models CareCrew can use, with their price in US dollars per million tokens (December 2026).
 * `fallback` is false for models the API cannot hand over to another model after a refusal.
 */
export const AI_MODELS = {
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2, fallback: true },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, fallback: true },
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1, fallback: true },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, fallback: false },
} as const;
export type AiModel = keyof typeof AI_MODELS;
export const AI_MODEL_NAMES = Object.keys(AI_MODELS) as [AiModel, ...AiModel[]];
export const DEFAULT_AI_MODEL: AiModel = 'claude-opus-5-6';
