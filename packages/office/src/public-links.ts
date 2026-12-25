import { OfficeProblem } from './desk';
import { findLink, type Pipeline, type Services } from '@carecrew/agents';
import { ageOn, istDateKey, newId, type ClinicRecordStamp, type Clinic, type Invoice, type Patient } from '@carecrew/core';
import { z } from 'zod';
import { checkFile, type StoredFileType } from './reports';

export const registrationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  birthDate: z.iso.date(),
  insurer: z.string().trim().max(100).optional(),
  marketing: z.boolean(),
  /** Needed when the patient is under 18. */
  guardianName: z.string().trim().min(2).max(100).optional(),
  guardianAgrees: z.boolean(),
  /** The language the consent texts were shown in, so the record holds what the person really read. */
  language: z.enum(['en', 'hi']),
});
export type Registration = z.infer<typeof registrationSchema>;
export type RegistrationResult = 'saved' | 'expired' | 'guardian_needed';

const MAX_FILES = 5;

/** What a patient can do with a private link and no account. An unknown or expired link returns nothing. */
export class PublicLinks {
  readonly #services: Services;
  readonly #pipeline: Pipeline;

  constructor(services: Services, pipeline: Pipeline) {
    this.#services = services;
    this.#pipeline = pipeline;
  }

  async report(token: string): Promise<{ clinic: string; expiresAt: string } | undefined> {
    const found = await findLink(this.#services, token, 'report');
    return found && { clinic: (await this.#clinic(found.store)).name, expiresAt: found.link.expiresAt };
  }

  /** Opening the file, not the page, counts as viewed, because chat apps load pages to make previews. */
  async reportFile(token: string): Promise<{ content: Uint8Array; type: StoredFileType } | undefined> {
    const found = await findLink(this.#services, token, 'report');
    const report = found?.link.targetId === undefined ? undefined : await found.store.reports.get(found.link.targetId);
    const content = report?.fileKey === undefined ? undefined : await this.#services.store.files.get(report.clinicId, report.fileKey);
    if (!found || !report || !content) return undefined;
    const now = this.#now();
    if (report.status !== 'viewed') await found.store.reports.update(report.id, { status: 'viewed', viewedAt: now, updatedAt: now });
    await found.store.links.update(found.link.id, { usedAt: now, updatedAt: now });
    await found.store.auditLog.insert({ ...this.#stamp(report.clinicId), actor: { kind: 'system' }, action: 'view', entity: 'reports', entityId: report.id, patientId: report.patientId, detail: 'Opened by the patient with a private link' });
    return { content, type: checkFile(content) };
  }

  async registration(token: string): Promise<{ clinic: Clinic; patient: Pick<Patient, 'name' | 'dateOfBirth' | 'insurer'>; insurers: string[]; done: boolean } | undefined> {
    const found = await findLink(this.#services, token, 'registration');
    const patient = found && (await found.store.patients.get(found.link.patientId));
    if (!found || !patient) return undefined;
    const insurers = await found.store.knowledge.list({ where: { kind: 'insurance' }, orderBy: 'title' });
    // Only the name is shown back. Whoever has the link must type the rest.
    return { clinic: await this.#clinic(found.store), patient: { name: patient.name }, insurers: insurers.map((entry) => entry.title), done: found.link.usedAt !== undefined };
  }

  async submitRegistration(token: string, input: Registration, files: readonly { name: string; content: Uint8Array }[]): Promise<RegistrationResult> {
    const found = await findLink(this.#services, token, 'registration');
    const patient = found && (await found.store.patients.get(found.link.patientId));
    if (!found || !patient || found.link.usedAt) return 'expired';
    const { store, link } = found;
    const now = this.#now();
    const isMinor = ageOn(input.birthDate, this.#services.clock.now()) < 18;
    if (isMinor && (!input.guardianName || !input.guardianAgrees)) return 'guardian_needed';
    if (input.birthDate > istDateKey(this.#services.clock.now())) throw new OfficeProblem('future_birth_date');
    const checked = files.slice(0, MAX_FILES).map((file) => ({ ...file, type: checkFile(file.content) }));

    const clinic = await this.#clinic(store);
    await store.patients.update(patient.id, {
      name: input.name,
      dateOfBirth: input.birthDate,
      insurer: input.insurer || undefined,
      guardian: isMinor && input.guardianName ? { name: input.guardianName, phone: patient.phone } : undefined,
      updatedAt: now,
    });
    const consents = [
      { purpose: 'marketing' as const, granted: input.marketing, text: clinic.consentTexts.marketing[input.language] },
      ...(isMinor ? [{ purpose: 'guardian' as const, granted: true, text: clinic.consentTexts.guardian[input.language] }] : []),
    ];
    for (const consent of consents) await store.consents.insert({ ...this.#stamp(clinic.clinicId), patientId: patient.id, ...consent, channel: 'form', recordedAt: now });
    for (const file of checked) {
      const fileKey = await this.#services.store.files.put(clinic.clinicId, file.content);
      await store.documents.insert({ ...this.#stamp(clinic.clinicId), patientId: patient.id, title: file.name.slice(0, 120) || 'Document', kind: 'previous_report', fileKey, contentType: file.type, addedBy: 'patient' });
    }
    await store.links.update(link.id, { usedAt: now, updatedAt: now });
    await store.auditLog.insert({ ...this.#stamp(clinic.clinicId), actor: { kind: 'system' }, action: 'update', entity: 'patients', entityId: patient.id, patientId: patient.id, detail: 'Registration form sent by the patient' });
    return 'saved';
  }

  async payment(token: string): Promise<{ clinic: string; amountPaise: number; status: Invoice['status'] } | undefined> {
    const found = await this.#bill(token);
    return found && { clinic: (await this.#clinic(found.store)).name, amountPaise: found.bill.amountPaise, status: found.bill.status };
  }

  /** Called once the payment provider confirms the money. Safe to call twice. */
  async paid(token: string): Promise<boolean> {
    const found = await this.#bill(token);
    if (!found) return false;
    if (found.bill.status !== 'due') return found.bill.status === 'paid';
    const bill = await found.store.invoices.update(found.bill.id, { status: 'paid', paidAt: this.#now(), updatedAt: this.#now() });
    await found.store.links.update(found.link.id, { usedAt: this.#now(), updatedAt: this.#now() });
    await this.#pipeline.outreach.paymentReceived(bill);
    return true;
  }

  async #bill(token: string) {
    const found = await findLink(this.#services, token, 'payment');
    const bill = found?.link.targetId === undefined ? undefined : await found.store.invoices.get(found.link.targetId);
    return found && bill && { ...found, bill };
  }

  async #clinic(store: NonNullable<Awaited<ReturnType<typeof findLink>>>['store']): Promise<Clinic> {
    const [clinic] = await store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    return clinic;
  }

  #now(): string {
    return this.#services.clock.now().toISOString();
  }

  #stamp(clinicId: string): ClinicRecordStamp {
    return { id: newId(), clinicId, createdAt: this.#now(), updatedAt: this.#now() };
  }
}
