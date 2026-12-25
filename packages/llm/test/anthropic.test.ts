import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AnthropicLlmProvider, costInPaise } from '../src/index';

/** Replies in the documented format of the Messages API. */
const reply = (text: string, changes: Record<string, unknown> = {}) => ({
  id: 'msg_fixture',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-6',
  content: [{ type: 'thinking', thinking: '', signature: 'fixture' }, { type: 'text', text }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 100, cache_read_input_tokens: 1_000, cache_creation_input_tokens: 0, output_tokens: 200 },
  ...changes,
});
const problem = (type: string) => ({ type: 'error', error: { type, message: 'fixture' }, request_id: 'req_fixture' });

type Answer = { status?: number; body: unknown } | 'hang';

function setUp(...answers: Answer[]) {
  const requests: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const fetchFixture = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requests.push({ url: url instanceof Request ? url.url : String(url), headers: new Headers(init?.headers), body: JSON.parse(init?.body as string) as Record<string, unknown> });
    const answer = answers[Math.min(requests.length, answers.length) - 1]!;
    if (answer === 'hang') return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
    // `retry-after-ms` keeps the waits between attempts short in tests.
    return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } }));
  };
  const make = (model: 'claude-opus-5-6' | 'claude-haiku-5-5' = 'claude-opus-5-6') => new AnthropicLlmProvider({ apiKey: 'test-key', model, usdToInr: 90, timeoutMs: 40, fetch: fetchFixture });
  return { requests, make };
}
const question = { task: 'colour', system: 'Name the colour.', input: 'The sky', schema: z.object({ colour: z.enum(['blue', 'red']) }) };

describe('AnthropicLlmProvider', () => {
  it('returns a checked answer with its cost', async () => {
    const { requests, make } = setUp({ body: reply('{"colour":"blue"}') });
    // 100 input, 1,000 cached and 200 output tokens cost 0.0046 dollars.
    expect(await make().ask(question)).toEqual({ ok: true, value: { colour: 'blue' }, costPaise: 41.4 });
    const [request] = requests;
    expect(request?.url).toContain('/v1/messages');
    expect(request?.headers.get('authorization')).toBe('Bearer test-key');
    expect(request?.body).toMatchObject({
      model: 'claude-opus-5-6',
      system: [{ text: 'Name the colour.', cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: 'The sky' }],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    // These settings are rejected by current models.
    for (const setting of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) expect(request?.body).not.toHaveProperty(setting);
  });

  it('does not ask for a fallback model where the API has none', async () => {
    const { requests, make } = setUp({ body: reply('{"colour":"red"}') });
    await make('claude-haiku-5-5').ask(question);
    expect(requests[0]?.body).not.toHaveProperty('fallbacks');
    expect(requests[0]?.headers.get('anthropic-beta') ?? '').not.toContain('fallback');
  });

  it.each([
    ['a refusal', reply('', { stop_reason: 'refusal', content: [] }), 'refused'],
    ['an answer that was cut off', reply('{"colour":"bl', { stop_reason: 'max_tokens' }), 'unusable'],
    ['an answer that never matched the schema', reply('{"colour":', { stop_reason: 'schema_enforcement_failed' }), 'unusable'],
    ['a value outside the schema', reply('{"colour":"green"}'), 'unusable'],
    ['text that is not JSON', reply('It is blue.'), 'unusable'],
    ['an empty answer', reply('', { content: [] }), 'unusable'],
  ])('gives no answer after %s', async (_, body, reason) => {
    expect(await setUp({ body }).make().ask(question)).toMatchObject({ ok: false, reason });
  });

  it.each([
    [401, 'authentication_error', 'bad_key', 1],
    [403, 'permission_error', 'bad_key', 1],
    [400, 'invalid_request_error', 'unavailable', 1],
    [429, 'rate_limit_error', 'busy', 2],
    [500, 'api_error', 'unavailable', 2],
    [529, 'overloaded_error', 'unavailable', 2],
  ])('gives no answer after a %i error, and tries again only when that can help', async (status, type, reason, attempts) => {
    const { requests, make } = setUp({ status, body: problem(type) });
    expect(await make().ask(question)).toEqual({ ok: false, reason, costPaise: 0 });
    expect(requests).toHaveLength(attempts);
  });

  it('answers when the second attempt works', async () => {
    const { make } = setUp({ status: 529, body: problem('overloaded_error') }, { body: reply('{"colour":"blue"}') });
    expect(await make().ask(question)).toMatchObject({ ok: true, value: { colour: 'blue' } });
  });

  it('stops waiting for a slow answer', async () => {
    const { requests, make } = setUp('hang');
    expect(await make().ask(question)).toMatchObject({ ok: false, reason: 'timeout' });
    expect(requests).toHaveLength(2);
  });
});

describe('costInPaise', () => {
  it('counts saving a prompt in the cache at the higher price', () => {
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: null, cache_creation_input_tokens: 1_000_000 };
    expect(costInPaise('claude-opus-5-6', usage, 90)).toBe(45_000);
  });
});
