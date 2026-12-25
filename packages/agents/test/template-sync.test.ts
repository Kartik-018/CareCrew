import { beforeEach, describe, expect, it } from 'vitest';
import { WHATSAPP_LANGUAGE, WhatsAppError, type RegisteredTemplate, type TemplateLibrary, type TemplateSubmission } from '@carecrew/channels';
import { DAY_MS } from '@carecrew/core';
import { Pipeline, TemplateSync } from '../src/index';
import { openClinic } from './clinic';

/** WhatsApp's list of templates, in memory. */
class FakeLibrary implements TemplateLibrary {
  readonly known = new Map<string, RegisteredTemplate>();
  readonly submissions: TemplateSubmission[] = [];
  failure: WhatsAppError | undefined;

  submit(template: TemplateSubmission): Promise<RegisteredTemplate> {
    if (this.failure) return Promise.reject(this.failure);
    this.submissions.push(template);
    const version = Number(/_v(\d+)$/.exec(template.replaces ?? '')?.[1] ?? 0) + 1;
    const entry: RegisteredTemplate = { whatsappName: `${template.name}${template.language === 'hinglish' ? '_hinglish' : ''}_v${version}`, language: WHATSAPP_LANGUAGE[template.language], status: 'pending', category: 'utility' };
    this.known.set(`${entry.whatsappName} ${entry.language}`, entry);
    return Promise.resolve(entry);
  }
  list(): Promise<RegisteredTemplate[]> {
    return Promise.resolve([...this.known.values()]);
  }
  decide(name: string, language: string, status: RegisteredTemplate['status'], category: RegisteredTemplate['category'] = 'utility'): void {
    this.known.set(`${name} ${language}`, { whatsappName: name, language, status, category });
  }
}

let clinic: Awaited<ReturnType<typeof openClinic>>;
let library: FakeLibrary;
let sync: TemplateSync;
beforeEach(async () => {
  clinic = await openClinic();
  library = new FakeLibrary();
  sync = new TemplateSync(clinic.services, library);
  for (const { id } of await clinic.store.templates.list()) await clinic.store.templates.update(id, { approval: 'draft' });
});
const template = async (id: string) => (await clinic.store.templates.get(id))!;
const propose = (id: string, body: string) => clinic.store.templates.update(id, { proposed: { body, status: 'pending', submittedAt: '2026-12-25T00:00:00.000Z' } });

describe('templates at WhatsApp', () => {
  it('sends every template once, with an example for each value', async () => {
    const total = (await clinic.store.templates.list()).length;
    expect(await sync.submit(clinic.clinicId, 'all')).toEqual({ submitted: total, refused: 0, isBusy: false });
    expect(await sync.submit(clinic.clinicId, 'all')).toEqual({ submitted: 0, refused: 0, isBusy: false });
    for (const { body, examples } of library.submissions) {
      expect(examples).toHaveLength(new Set(body.match(/\{\{\d+\}\}/g)).size);
      expect(examples.every((example) => example.length > 0 && !example.includes('\n'))).toBe(true);
    }
    expect(await template('appointment_reminder-hinglish')).toMatchObject({ whatsappName: 'appointment_reminder_hinglish_v1', approval: 'pending' });
  });

  it('keeps English and Hindi apart, although they share a name', async () => {
    await sync.submit(clinic.clinicId, 'all');
    library.decide('report_ready_v1', 'en', 'approved');
    library.decide('report_ready_v1', 'hi', 'rejected');
    expect(await sync.refresh(clinic.clinicId)).toBe(2);
    expect([(await template('report_ready-en')).approval, (await template('report_ready-hi')).approval, (await template('report_ready-hinglish')).approval]).toEqual(['approved', 'rejected', 'pending']);
    expect(await sync.refresh(clinic.clinicId)).toBe(0);
  });

  it('uses the old wording until the new one is approved', async () => {
    await sync.submit(clinic.clinicId, 'all');
    library.decide('report_ready_v1', 'en', 'approved');
    await sync.refresh(clinic.clinicId);
    const old = (await template('report_ready-en')).body;
    await propose('report_ready-en', 'Hello! {{1}} has your report. Reply REPORT to get it.');
    expect(await sync.submit(clinic.clinicId, 'proposed')).toMatchObject({ submitted: 1 });
    await sync.refresh(clinic.clinicId);
    expect(await template('report_ready-en')).toMatchObject({ body: old, approval: 'approved', whatsappName: 'report_ready_v1', proposed: { whatsappName: 'report_ready_v2', status: 'pending' } });
    library.decide('report_ready_v2', 'en', 'approved', 'marketing');
    await sync.refresh(clinic.clinicId);
    const now = await template('report_ready-en');
    expect(now).toMatchObject({ body: 'Hello! {{1}} has your report. Reply REPORT to get it.', approval: 'approved', whatsappName: 'report_ready_v2', category: 'marketing' });
    expect(now.proposed).toBeUndefined();
  });

  it('keeps the old wording when the new one is refused', async () => {
    await sync.submit(clinic.clinicId, 'all');
    await propose('report_ready-en', 'New {{1}} wording.');
    library.failure = new WhatsAppError(100, undefined, false, 'bad form');
    expect(await sync.submit(clinic.clinicId, 'proposed')).toMatchObject({ refused: 1 });
    expect(await template('report_ready-en')).toMatchObject({ whatsappName: 'report_ready_v1', proposed: { status: 'rejected' } });
  });

  it('stops when WhatsApp is busy, and the daily check carries on', async () => {
    const pipeline = new Pipeline({ ...clinic.services, templates: library });
    await pipeline.outreach.scheduleTemplateCheck(clinic.clinicId);
    await propose('report_ready-en', 'Hello! {{1}} has your report. Reply REPORT to get it.');
    library.failure = new WhatsAppError(4, undefined, true, 'too many');
    expect(await sync.submit(clinic.clinicId, 'proposed')).toEqual({ submitted: 0, refused: 0, isBusy: true });
    expect((await template('report_ready-en')).proposed?.status).toBe('pending');
    library.failure = undefined;
    clinic.clock.advanceTo(new Date(clinic.clock.now().getTime() + DAY_MS));
    await pipeline.queue.runDue();
    expect(library.submissions.map((item) => item.name)).toEqual(['report_ready']);
    expect(await clinic.store.jobs.list({ where: { type: 'check_templates', status: 'waiting' } })).toHaveLength(1);
  });

  it('stops using a template that is gone or paused at WhatsApp', async () => {
    await sync.submit(clinic.clinicId, 'all');
    library.decide('report_ready_v1', 'en', 'approved');
    await sync.refresh(clinic.clinicId);
    library.known.delete('report_ready_v1 en');
    await sync.refresh(clinic.clinicId);
    expect((await template('report_ready-en')).approval).toBe('rejected');
  });

  it('sends a planned message under the name WhatsApp knows', async () => {
    await clinic.say('Hello');
    clinic.clock.advanceTo(new Date(clinic.clock.now().getTime() + 2 * DAY_MS));
    await sync.submit(clinic.clinicId, 'all');
    library.decide('report_ready_v1', 'en', 'approved');
    library.decide('report_ready_hinglish_v1', 'hi', 'approved');
    await sync.refresh(clinic.clinicId);
    const { id: patientId } = await clinic.patient();
    await clinic.store.reports.insert({ ...clinic.stamp, id: 'r1', patientId, title: 'Demo', status: 'ready' });
    expect(await clinic.pipeline.outreach.reportReady(clinic.clinicId, 'r1')).toMatchObject({ decision: 'send' });
    expect(clinic.channel.sent.at(-1)?.template?.whatsappName).toMatch(/^report_ready(_hinglish)?_v1$/);
  });
});
