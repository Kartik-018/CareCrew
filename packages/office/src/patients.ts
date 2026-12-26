import { ageOn, istDateKey, type Consent, type Patient } from '@carecrew/core';
import { Desk, OfficeProblem, type PatientSummary } from './desk';
import { checkFile, type StoredFileType } from './reports';

export interface PatientRow extends PatientSummary {
  age?: number;
  nextVisit?: string;
  optedOut: boolean;
}
export interface TimelineEntry {
  id: string;
  at: string;
  kind: 'visit' | 'report' | 'bill' | 'care' | 'consent';
  /** A status or purpose the screen translates. */
  state: string;
  text?: string;
}
export interface PatientProfile extends PatientSummary {
  dateOfBirth?: string;
  age?: number;
  language: Patient['language'];
  guardian?: { name: string; phone?: string };
  insurer?: string;
  optedOut: boolean;
  phoneConfirmed: boolean;
  conversationId?: string;
  consents: { purpose: Consent['purpose']; granted: boolean; channel: Consent['channel']; text: string; at: string }[];
  /** Missing for staff who may not open medical files. */
  documents?: { id: string; title: string; addedBy: 'patient' | 'staff'; at: string }[];
  timeline: TimelineEntry[];
}
export interface PatientDetails {
  name: string;
  phone: string;
  dateOfBirth?: string;
  language: Patient['language'];
  insurer?: string;
  guardian?: { name: string; phone?: string };
}

const MAX_RESULTS = 50;

/** Patient records, shown and changed according to the person's role. */
export class PatientDesk extends Desk {
  async search(query = '', limit = MAX_RESULTS): Promise<PatientRow[]> {
    await this.require('patients.view', 'patients');
    // Names are encrypted, so they are compared here and not in the database.
    const patients = await this.visiblePatients();
    const wanted = query.trim().toLocaleLowerCase();
    const digits = wanted.replace(/\D/g, '');
    const found = [...patients.values()]
      .filter((patient) => !wanted || patient.name.toLocaleLowerCase().includes(wanted) || (digits.length >= 3 && patient.phone?.includes(digits)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit);
    const visits = await this.store.appointments.list({ where: { status: 'booked' }, oneOf: { patientId: found.map((patient) => patient.id) }, from: { startsAt: this.now() }, orderBy: 'startsAt' });
    await this.audit('view', 'patients', undefined, undefined, wanted ? 'Searched' : 'Opened the list');
    return found.map((patient) => ({
      ...this.summary(patient),
      age: patient.dateOfBirth === undefined ? undefined : ageOn(patient.dateOfBirth, this.clock.now()),
      nextVisit: visits.find((visit) => visit.patientId === patient.id)?.startsAt,
      optedOut: patient.optedOutAt !== undefined,
    }));
  }

  async profile(patientId: string): Promise<PatientProfile> {
    await this.require('patients.view', 'patients', patientId);
    const patient = await this.openPatient(patientId);
    const where = { patientId };
    const [consents, documents, visits, doctors, reports, bills, plans, [conversation]] = await Promise.all([
      this.store.consents.list({ where, orderBy: 'recordedAt', descending: true }),
      this.store.documents.list({ where, descending: true }),
      this.store.appointments.list({ where }),
      this.store.doctors.list(),
      this.store.reports.list({ where }),
      this.store.invoices.list({ where }),
      this.store.carePlans.list({ where }),
      this.store.conversations.list({ where, limit: 1 }),
    ]);
    await this.audit('view', 'patients', patientId, patientId);
    const isClinical = this.allows('clinical.view');
    const timeline: TimelineEntry[] = [
      ...visits.map((visit) => ({ id: visit.id, at: visit.startsAt, kind: 'visit' as const, state: visit.status, text: doctors.find((doctor) => doctor.id === visit.doctorId)?.name })),
      ...reports.map((report) => ({ id: report.id, at: report.updatedAt, kind: 'report' as const, state: report.status, text: isClinical ? report.title : undefined })),
      ...(this.allows('billing.manage') ? bills.map((bill) => ({ id: bill.id, at: bill.dueAt, kind: 'bill' as const, state: bill.status, text: bill.description })) : []),
      ...plans.map((plan) => ({ id: plan.id, at: plan.dueAt, kind: 'care' as const, state: plan.kind, text: isClinical ? plan.text : undefined })),
      ...consents.map((consent) => ({ id: consent.id, at: consent.recordedAt, kind: 'consent' as const, state: consent.granted ? 'granted' : 'withdrawn', text: undefined })),
    ].sort((a, b) => (a.at < b.at ? 1 : -1));
    return {
      ...this.summary(patient),
      dateOfBirth: patient.dateOfBirth,
      age: patient.dateOfBirth === undefined ? undefined : ageOn(patient.dateOfBirth, this.clock.now()),
      language: patient.language,
      guardian: patient.guardian,
      insurer: patient.insurer,
      optedOut: patient.optedOutAt !== undefined,
      phoneConfirmed: patient.phoneVerifiedAt !== undefined,
      conversationId: conversation?.id,
      consents: consents.map((consent) => ({ purpose: consent.purpose, granted: consent.granted, channel: consent.channel, text: consent.text, at: consent.recordedAt })),
      documents: this.allows('reports.view_contents') ? documents.map((document) => ({ id: document.id, title: document.title, addedBy: document.addedBy, at: document.createdAt })) : undefined,
      timeline,
    };
  }

  /** Adds someone who called or walked in and agreed to care messages at the desk. */
  async add(details: PatientDetails): Promise<string> {
    await this.require('patients.edit', 'patients');
    const [existing] = await this.store.patients.list({ where: { phone: details.phone }, limit: 1 });
    if (existing) throw new OfficeProblem('phone_exists');
    const patient = await this.store.patients.insert({ ...this.stamp(), ...this.#clean(details) });
    await this.audit('create', 'patients', patient.id, patient.id);
    await this.recordConsent(patient.id, 'care', true);
    return patient.id;
  }

  async update(patientId: string, details: PatientDetails): Promise<void> {
    await this.require('patients.edit', 'patients', patientId);
    const patient = await this.openPatient(patientId);
    const [other] = await this.store.patients.list({ where: { phone: details.phone }, limit: 1 });
    if (other && other.id !== patientId) throw new OfficeProblem('phone_exists');
    const isNewPhone = details.phone !== patient.phone;
    // A new number has not been confirmed by anyone, so the old confirmation is dropped.
    await this.store.patients.update(patientId, { ...this.#clean(details), ...(isNewPhone ? { phoneVerifiedAt: undefined } : {}), updatedAt: this.now() });
    if (isNewPhone) await this.#forgetIdentity(patientId);
    await this.audit('update', 'patients', patientId, patientId);
  }

  /** Records what the person agreed to or refused at the front desk. */
  async recordConsent(patientId: string, purpose: Consent['purpose'], granted: boolean): Promise<void> {
    await this.require('patients.edit', 'consents');
    const patient = await this.openPatient(patientId);
    const [clinic] = await this.store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    await this.store.consents.insert({ ...this.stamp(), patientId, purpose, granted, channel: 'front_desk', text: clinic.consentTexts[purpose][patient.language], recordedAt: this.now() });
    if (purpose === 'care') await this.store.patients.update(patientId, { optedOutAt: granted ? undefined : this.now(), updatedAt: this.now() });
    await this.audit('update', 'consents', undefined, patientId, `${purpose}: ${granted ? 'agreed' : 'withdrawn'}`);
  }

  async openDocument(documentId: string): Promise<{ content: Uint8Array; type: StoredFileType }> {
    await this.require('reports.view_contents', 'documents', documentId);
    const document = await this.store.documents.get(documentId);
    if (!document) throw new OfficeProblem('not_yours');
    await this.openPatient(document.patientId);
    const content = await this.files.get(this.staff.clinicId, document.fileKey);
    if (!content) throw new OfficeProblem('not_yours');
    await this.audit('view', 'documents', documentId, document.patientId, 'Opened the file');
    return { content, type: checkFile(content) };
  }

  #clean(details: PatientDetails): PatientDetails {
    const { name, phone, dateOfBirth, language, insurer, guardian } = details;
    if (dateOfBirth !== undefined && dateOfBirth > istDateKey(this.clock.now())) throw new OfficeProblem('future_birth_date');
    return { name: this.textOf(name), phone, dateOfBirth, language, insurer, guardian };
  }

  async #forgetIdentity(patientId: string): Promise<void> {
    const [conversation] = await this.store.conversations.list({ where: { patientId }, limit: 1 });
    if (conversation) await this.store.conversations.update(conversation.id, { identityVerifiedUntil: undefined, pending: undefined, updatedAt: this.now() });
  }
}
