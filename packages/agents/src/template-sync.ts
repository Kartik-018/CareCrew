import { WHATSAPP_LANGUAGE, WhatsAppError, type RegisteredTemplate, type TemplateLibrary } from '@carecrew/channels';
import type { Entities } from '@carecrew/core';
import type { Services } from './services';
import { isTemplateName } from './templates';
import { formatDay, formatRupees, formatTime, TEMPLATES } from './wording';

type Template = Entities['templates'];
type TemplateValue = (typeof TEMPLATES)[keyof typeof TEMPLATES]['values'][number];

export interface TemplateSyncResult {
  submitted: number;
  /** Wording that WhatsApp did not accept at all, for example because of its form. */
  refused: number;
  /** WhatsApp did not answer, so some wording has not been sent yet. */
  isBusy: boolean;
}

/** Keeps the clinic's templates and the ones at WhatsApp the same. */
export class TemplateSync {
  readonly #services: Pick<Services, 'store' | 'clock' | 'appUrl'>;
  readonly #library: TemplateLibrary;

  constructor(services: Pick<Services, 'store' | 'clock' | 'appUrl'>, library: TemplateLibrary) {
    this.#services = services;
    this.#library = library;
  }

  static from(services: Pick<Services, 'store' | 'clock' | 'appUrl' | 'templates'>): TemplateSync | undefined {
    return services.templates && new TemplateSync(services, services.templates);
  }

  /** Sends wording that WhatsApp does not have yet: new wording from the Templates page, or every template. */
  submit(clinicId: string, which: 'proposed' | 'all'): Promise<TemplateSyncResult> {
    return this.#services.store.exclusive(`templates:${clinicId}`, async () => {
      const store = this.#services.store.forClinic(clinicId);
      const result: TemplateSyncResult = { submitted: 0, refused: 0, isBusy: false };
      for (const row of await store.templates.list()) {
        const { proposed } = row;
        const isNew = which === 'all' && row.whatsappName === undefined;
        const isProposed = proposed?.status === 'pending' && proposed.whatsappName === undefined;
        for (const kind of [isNew && 'body', isProposed && 'proposed'] as const) {
          if (!kind) continue;
          try {
            const sent = await this.#send(row, kind === 'body' ? row.body : (proposed?.body ?? ''));
            await this.#save(row, kind, sent);
            result.submitted++;
          } catch (error) {
            if (!(error instanceof WhatsAppError)) throw error;
            if (error.isTemporary) return { ...result, isBusy: true };
            await this.#save(row, kind, { status: 'rejected' });
            result.refused++;
          }
        }
      }
      return result;
    });
  }

  /** Reads WhatsApp's decisions. Returns how many templates changed. */
  refresh(clinicId: string): Promise<number> {
    return this.#services.store.exclusive(`templates:${clinicId}`, async () => {
      const store = this.#services.store.forClinic(clinicId);
      const found = new Map((await this.#library.list()).map((item) => [`${item.whatsappName} ${item.language}`, item]));
      let changed = 0;
      for (const row of await store.templates.list()) {
        const at = (name: string | undefined) => (name === undefined ? undefined : found.get(`${name} ${WHATSAPP_LANGUAGE[row.language]}`));
        const isGone = row.approval === 'approved' && row.whatsappName !== undefined && !at(row.whatsappName);
        const current = isGone ? { status: 'rejected' as const, category: row.category } : at(row.whatsappName);
        const next = at(row.proposed?.whatsappName);
        if (current && (current.status !== row.approval || current.category !== row.category)) {
          await this.#save(row, 'body', current);
          changed++;
        }
        if (next && next.status !== row.proposed?.status) {
          await this.#save(row, 'proposed', next);
          changed++;
        }
      }
      return changed;
    });
  }

  async #send(row: Template, body: string): Promise<RegisteredTemplate> {
    const { store, clock, appUrl } = this.#services;
    const [clinic] = await store.forClinic(row.clinicId).clinics.list({ limit: 1 });
    const { language } = row;
    const now = clock.now().toISOString();
    // Invented values that show WhatsApp's reviewers what each gap holds.
    const examples: Record<TemplateValue, string> = {
      doctor: 'Dr. Anika Rao',
      time: formatTime(now, language),
      date: formatDay(now, language),
      token: '7',
      clinic: clinic?.name ?? 'Demo Clinic',
      text: 'Please bring your earlier reports.',
      amount: formatRupees(60_000),
      link: `${appUrl}/pay/example`,
    };
    const values = isTemplateName(row.name) ? TEMPLATES[row.name].values : [];
    return this.#library.submit({ name: row.name, language, category: row.category, body, examples: values.map((value) => examples[value]), replaces: row.whatsappName });
  }

  /** New wording replaces the old one only when WhatsApp has approved it. */
  async #save(row: Template, kind: 'body' | 'proposed', { status, whatsappName, category }: Partial<RegisteredTemplate> & Pick<RegisteredTemplate, 'status'>): Promise<void> {
    const { templates } = this.#services.store.forClinic(row.clinicId);
    const updatedAt = this.#services.clock.now().toISOString();
    if (kind === 'body') {
      await templates.update(row.id, { approval: status, whatsappName: whatsappName ?? row.whatsappName, category: category ?? row.category, updatedAt });
      return;
    }
    // Someone may have withdrawn the new wording meanwhile.
    const proposed = (await templates.get(row.id))?.proposed;
    if (proposed?.body !== row.proposed?.body || !proposed) return;
    const name = whatsappName ?? proposed.whatsappName;
    if (status === 'approved') await templates.update(row.id, { body: proposed.body, approval: 'approved', whatsappName: name, category: category ?? row.category, proposed: undefined, updatedAt });
    else await templates.update(row.id, { proposed: { ...proposed, status, whatsappName: name }, updatedAt });
  }
}
