import type { Language } from '@carecrew/core';
import { z } from 'zod';
import { WhatsAppApi, WhatsAppError, type WhatsAppApiOptions } from './api';

export type TemplateStatus = 'approved' | 'pending' | 'rejected';
export interface TemplateSubmission {
  /** What it is called in CareCrew, such as "appointment_reminder". */
  name: string;
  language: Language;
  category: 'utility' | 'marketing';
  body: string;
  /** One example for each value. WhatsApp's reviewers read them. */
  examples: readonly string[];
  /** The name of the wording it replaces, so that the new one gets the next number. */
  replaces?: string;
}
export interface RegisteredTemplate {
  whatsappName: string;
  /** WhatsApp's code. English and Hindi share their names. */
  language: string;
  status: TemplateStatus;
  category: 'utility' | 'marketing';
}

/** Where WhatsApp keeps the clinic's templates. */
export interface TemplateLibrary {
  submit(template: TemplateSubmission): Promise<RegisteredTemplate>;
  list(): Promise<RegisteredTemplate[]>;
}

/** WhatsApp has no code for Hinglish, so it is registered as Hindi with "hinglish" in its name. */
export const WHATSAPP_LANGUAGE: Readonly<Record<Language, string>> = { en: 'en', hi: 'hi', hinglish: 'hi' };

/** "Content in This Language Already Exists" */
const NAME_TAKEN = 2_388_024;
const MAX_NAMES = 20;
const PAGE = 100;
const MAX_PAGES = 20;

const category = z.string().transform((value) => (value.toUpperCase() === 'UTILITY' ? ('utility' as const) : ('marketing' as const)));
/** Paused, disabled and archived templates cannot be sent, just like rejected ones. */
const status = z.string().transform((value): TemplateStatus => {
  const known = value.toUpperCase();
  if (known === 'APPROVED') return 'approved';
  return ['PENDING', 'IN_APPEAL', 'PENDING_REVIEW'].includes(known) ? 'pending' : 'rejected';
});
const createdSchema = z.object({ status, category });
const pageSchema = z.object({ data: z.array(z.object({ name: z.string(), language: z.string(), status, category })), paging: z.object({ cursors: z.object({ after: z.string().optional() }).optional(), next: z.string().optional() }).optional() });

/**
 * Sends template wording to WhatsApp for approval and reads the decisions. New wording always gets a new name. That way
 * the approved wording stays in use while WhatsApp looks at the new one.
 */
export class WhatsAppTemplates implements TemplateLibrary {
  readonly #api: WhatsAppApi;
  readonly #accountId: string;

  constructor({ businessAccountId, ...options }: WhatsAppApiOptions & { businessAccountId: string }) {
    this.#api = new WhatsAppApi(options);
    this.#accountId = businessAccountId;
  }

  async submit({ name, language, category: wanted, body, examples, replaces }: TemplateSubmission): Promise<RegisteredTemplate> {
    const base = language === 'hinglish' ? `${name}_hinglish` : name;
    const first = Number(/_v(\d+)$/.exec(replaces ?? '')?.[1] ?? 0) + 1;
    for (let version = first; ; version++) {
      const whatsappName = `${base}_v${version}`;
      try {
        const created = await this.#api.call('POST', `${this.#accountId}/message_templates`, createdSchema, {
          name: whatsappName,
          language: WHATSAPP_LANGUAGE[language],
          category: wanted.toUpperCase(),
          parameter_format: 'positional',
          components: [{ type: 'BODY', text: body, ...(examples.length > 0 && { example: { body_text: [examples] } }) }],
        });
        return { whatsappName, language: WHATSAPP_LANGUAGE[language], ...created };
      } catch (error) {
        // An earlier installation may have used this name.
        if (!(error instanceof WhatsAppError && error.subcode === NAME_TAKEN) || version >= first + MAX_NAMES) throw error;
      }
    }
  }

  async list(): Promise<RegisteredTemplate[]> {
    const found: RegisteredTemplate[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ fields: 'name,language,status,category', limit: String(PAGE), ...(after !== undefined && { after }) });
      const { data, paging } = await this.#api.call('GET', `${this.#accountId}/message_templates?${query.toString()}`, pageSchema);
      found.push(...data.map((item) => ({ whatsappName: item.name, language: item.language, status: item.status, category: item.category })));
      after = paging?.next === undefined ? undefined : paging.cursors?.after;
      if (after === undefined) break;
    }
    return found;
  }
}
