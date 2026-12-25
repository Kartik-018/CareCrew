import { timingSafeEqual } from 'node:crypto';
import type { Pipeline, TemplateSync } from '@carecrew/agents';
import { ClinicNumberChannel, isFromWhatsApp, readWebhook, WhatsAppCloudChannel, WhatsAppTemplates, type WhatsAppEvent } from '@carecrew/channels';
import type { Env } from '@carecrew/config';
import { DEMO_CLINIC_ID } from '@carecrew/demo';
import type { Store } from '@carecrew/store';
import { logError } from './log';

/** Something the person who installs CareCrew has to do first. The message says what. */
export class NotReadyError extends Error {
  override name = 'NotReadyError';
}

/** The clinic whose patients write to the connected WhatsApp number. */
export async function clinicOfNumber({ DEMO_MODE, WHATSAPP_CLINIC_ID }: Pick<Env, 'DEMO_MODE' | 'WHATSAPP_CLINIC_ID'>, store: Pick<Store, 'clinicIds'>): Promise<string> {
  if (DEMO_MODE) return DEMO_CLINIC_ID;
  const ids = await store.clinicIds();
  const id = WHATSAPP_CLINIC_ID ?? (ids.length === 1 ? ids[0] : undefined);
  if (id !== undefined && ids.includes(id)) return id;
  throw new NotReadyError(ids.length === 0 ? 'There is no clinic yet. Run "pnpm clinic:create"' : `Set WHATSAPP_CLINIC_ID in .env to the clinic that the WhatsApp number belongs to: ${ids.join(' or ')}`);
}

/** The settings are checked when the app starts, so a missing one here is a mistake in the code. */
function need(env: Env, key: 'WHATSAPP_ACCESS_TOKEN' | 'WHATSAPP_PHONE_NUMBER_ID' | 'WHATSAPP_BUSINESS_ACCOUNT_ID' | 'WHATSAPP_APP_SECRET' | 'WHATSAPP_VERIFY_TOKEN'): string {
  const value = env[key];
  if (value === undefined) throw new Error(`${key} is missing`);
  return value;
}

export function connectWhatsApp(env: Env, store: Pick<Store, 'clinicIds'>, request?: typeof fetch): { channel: ClinicNumberChannel; templates: WhatsAppTemplates } {
  const options = { accessToken: need(env, 'WHATSAPP_ACCESS_TOKEN'), ...(request && { fetch: request }) };
  const cloud = new WhatsAppCloudChannel({ ...options, phoneNumberId: need(env, 'WHATSAPP_PHONE_NUMBER_ID') });
  return {
    channel: new ClinicNumberChannel(cloud, () => clinicOfNumber(env, store), { isDemo: env.DEMO_MODE }),
    templates: new WhatsAppTemplates({ ...options, businessAccountId: need(env, 'WHATSAPP_BUSINESS_ACCOUNT_ID') }),
  };
}

export interface WebhookAnswer {
  status: 200 | 401 | 503;
  /** The rest of the work, to do after WhatsApp has its answer. Never fails. */
  work: () => Promise<void>;
}

const NOTHING = () => Promise.resolve();
/** WhatsApp can report on a message before our own record of it is saved. */
const UNKNOWN_MESSAGE_WAIT_MS = 2_000;

/** Takes what WhatsApp sends to the app. */
export class WhatsAppInbox {
  readonly #env: Env;
  readonly #store: Pick<Store, 'clinicIds'>;
  readonly #pipeline: Pipeline;
  readonly #templates: TemplateSync | undefined;

  constructor({ env, store, pipeline, templates }: { env: Env; store: Pick<Store, 'clinicIds'>; pipeline: Pipeline; templates?: TemplateSync }) {
    this.#env = env;
    this.#store = store;
    this.#pipeline = pipeline;
    this.#templates = templates;
  }

  /** WhatsApp asks once, when the webhook is set up, whether this address really belongs to us. */
  answerSetup(query: URLSearchParams): string | undefined {
    const [mode, token, challenge] = ['hub.mode', 'hub.verify_token', 'hub.challenge'].map((name) => query.get(name) ?? '');
    const [given, expected] = [Buffer.from(token ?? ''), Buffer.from(need(this.#env, 'WHATSAPP_VERIFY_TOKEN'))];
    const isOurs = given.length === expected.length && timingSafeEqual(given, expected);
    return mode === 'subscribe' && isOurs && /^[\w-]{1,200}$/.test(challenge ?? '') ? challenge : undefined;
  }

  /**
   * Messages are saved before WhatsApp gets its answer. If that fails, WhatsApp sends everything again later, and the
   * messages that were saved are recognised.
   */
  async receive(body: Uint8Array, signature: string | null): Promise<WebhookAnswer> {
    if (!isFromWhatsApp(body, signature, need(this.#env, 'WHATSAPP_APP_SECRET'))) return { status: 401, work: NOTHING };
    let events: WhatsAppEvent[];
    try {
      events = readWebhook(JSON.parse(Buffer.from(body).toString('utf8')), need(this.#env, 'WHATSAPP_PHONE_NUMBER_ID'));
    } catch (error) {
      // The same text would come again for a week, and it would be just as unreadable.
      logError(error);
      return { status: 200, work: NOTHING };
    }
    try {
      const clinicId = events.length === 0 ? '' : await clinicOfNumber(this.#env, this.#store);
      const work: (() => Promise<unknown>)[] = [];
      for (const event of events) work.push(await this.#take(clinicId, event));
      // One slow answer must not hold up another patient. Replies to the same person still go out in order.
      return { status: 200, work: async () => void (await Promise.all(work.map((run) => run().catch(logError)))) };
    } catch (error) {
      logError(error);
      return { status: 503, work: NOTHING };
    }
  }

  /** Saves what must not be lost, and returns what can wait. */
  async #take(clinicId: string, event: WhatsAppEvent): Promise<() => Promise<unknown>> {
    const pipeline = this.#pipeline;
    switch (event.kind) {
      case 'message': {
        const { text, media, externalId, profileName, from: phone, userId: whatsappId } = event;
        // The demo clock can be days ahead of the real one.
        const sentAt = this.#env.DEMO_MODE ? undefined : event.sentAt;
        return (await pipeline.accept({ clinicId, from: { phone, whatsappId }, text, media, externalId, profileName, sentAt })) ?? NOTHING;
      }
      case 'phone_shared':
        await pipeline.phoneShared(clinicId, event.userId, event.phone);
        return NOTHING;
      case 'number_changed':
        await pipeline.numberChanged(clinicId, { phone: event.from, whatsappId: event.previousUserId }, event.userId);
        return NOTHING;
      case 'status':
        return async () => {
          if (await pipeline.delivery(clinicId, event)) return;
          await new Promise((resolve) => setTimeout(resolve, UNKNOWN_MESSAGE_WAIT_MS));
          await pipeline.delivery(clinicId, event);
        };
      case 'templates_changed':
        return () => this.#templates?.refresh(clinicId) ?? NOTHING();
    }
  }
}
