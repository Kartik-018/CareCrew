import { z } from 'zod';
import type { SmsMessage, SmsSender } from './index';

const TIMEOUT_MS = 10_000;
const CODE_MINUTES = '10';

export interface Msg91Options {
  authKey: string;
  /** The registered wording for codes, with ##OTP## in it. */
  codeTemplateId: string;
  /** The registered wording for visit reminders, with ##clinic##, ##time## and ##phone## in it. */
  reminderTemplateId?: string;
  fetch?: typeof fetch;
}

/** MSG91 answers with status 200 for most mistakes too, and says "error" inside. */
const answerSchema = z.object({ type: z.string() });

/** Sends SMS in India through MSG91. */
export class Msg91SmsSender implements SmsSender {
  readonly name = 'msg91';
  readonly #options: Msg91Options;

  constructor(options: Msg91Options) {
    this.#options = options;
  }

  async send(message: SmsMessage): Promise<void> {
    // MSG91 wants the country code without "+".
    const mobile = message.to.replace('+', '');
    if (message.kind === 'code') {
      const { codeTemplateId } = this.#options;
      await this.#call(`otp?${new URLSearchParams({ template_id: codeTemplateId, mobile, otp: message.code, otp_expiry: CODE_MINUTES }).toString()}`, {});
      return;
    }
    const { reminderTemplateId } = this.#options;
    if (!reminderTemplateId) throw new Error('SMS reminders need MSG91_REMINDER_TEMPLATE_ID in .env');
    await this.#call('flow', { template_id: reminderTemplateId, short_url: '0', recipients: [{ mobiles: mobile, clinic: message.clinic, time: message.time, phone: message.phone }] });
  }

  async #call(path: string, body: object): Promise<void> {
    let response: Response;
    let answer: unknown;
    try {
      response = await (this.#options.fetch ?? fetch)(`https://control.msg91.com/api/v5/${path}`, {
        method: 'POST',
        headers: { authkey: this.#options.authKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      answer = await response.json().catch(() => undefined);
    } catch {
      // The address holds the code and the number, so the original error is not passed on.
      throw new Error('The SMS service did not answer');
    }
    const { data } = answerSchema.safeParse(answer);
    if (!response.ok || data?.type !== 'success') throw new Error(`The SMS service refused the message (status ${response.status})`);
  }
}
