import { z } from 'zod';
import { ChannelError } from '../channel';

export const GRAPH_VERSION = 'v26.0';
const TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [500, 2_000];
/** WhatsApp's codes for "busy, try again". Everything else needs a change first. */
const TEMPORARY = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 131057, 133004, 2494100]);

const errorSchema = z.object({ error: z.object({ code: z.number(), error_subcode: z.number().optional(), message: z.string().optional(), error_data: z.object({ details: z.string().optional() }).optional() }) });

export interface WhatsAppApiOptions {
  accessToken: string;
  fetch?: typeof fetch;
  /** Waits between tries. Replaced in tests. */
  wait?: (ms: number) => Promise<void>;
}

/** An error from WhatsApp. The text never holds a phone number or the access token. */
export class WhatsAppError extends ChannelError {
  readonly subcode: number | undefined;

  constructor(code: number | undefined, subcode: number | undefined, isTemporary: boolean, detail: string) {
    super(`WhatsApp${code === undefined ? '' : ` error ${code}`}: ${detail.replace(/\d[\d\s-]{6,}\d/g, '[number]').slice(0, 200)}`, { isTemporary, code });
    this.name = 'WhatsAppError';
    this.subcode = subcode;
  }
}

/** Calls WhatsApp's Graph API and tries again when it is busy. */
export class WhatsAppApi {
  readonly #options: Required<WhatsAppApiOptions>;

  constructor(options: WhatsAppApiOptions) {
    this.#options = { fetch: (...values) => fetch(...values), wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), ...options };
  }

  async call<T>(method: 'GET' | 'POST', path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.#once(method, path, schema, body);
      } catch (error) {
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined || !(error instanceof WhatsAppError && error.isTemporary)) throw error;
        await this.#options.wait(delay);
      }
    }
  }

  async #once<T>(method: 'GET' | 'POST', path: string, schema: z.ZodType<T>, body: unknown): Promise<T> {
    let response: Response;
    let text: string;
    try {
      response = await this.#options.fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, {
        method,
        headers: { authorization: `Bearer ${this.#options.accessToken}`, ...(body !== undefined && { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      text = await response.text();
    } catch {
      throw new WhatsAppError(undefined, undefined, true, 'no answer');
    }
    const answer = parseJson(text);
    if (!response.ok) {
      const { data } = errorSchema.safeParse(answer);
      if (!data) throw new WhatsAppError(undefined, undefined, response.status >= 500 || response.status === 429, `status ${response.status}`);
      const { code, error_subcode: subcode, message, error_data: extra } = data.error;
      throw new WhatsAppError(code, subcode, TEMPORARY.has(code) || response.status >= 500, extra?.details ?? message ?? 'no details');
    }
    const result = schema.safeParse(answer);
    if (!result.success) throw new WhatsAppError(undefined, undefined, false, 'an answer in an unknown form');
    return result.data;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
