import { DAY_MS, istDateKey, MIN_RETENTION_DAYS, type Clinic, type Consent, type Entities, type Patient } from '@carecrew/core';
import { maskName, maskPhone } from '@carecrew/security';
import { activityOf, erasePatient } from '@carecrew/store';
import { Desk, OfficeProblem, type PatientSummary } from './desk';

type PrivacyRequest = Entities['privacyRequests'];
type AuditEntry = Entities['auditLog'];

export interface RequestRow {
  id: string;
  patient: PatientSummary;
  kind: PrivacyRequest['kind'];
  status: PrivacyRequest['status'];
  note?: string;
  outcome?: string;
  keptUntil?: string;
  at: string;
}
export interface ErasureCheck {
  isInUse: boolean;
  lastActivity: string;
  lastVisit?: string;
  /** The day after which nothing we know of needs the record. Missing when it can go now. */
  suggestedHold?: string;
}
export interface ConsentSummary {
  patients: number;
  agreed: Record<Consent['purpose'], number>;
  withdrawn: Record<Consent['purpose'], number>;
  optedOut: number;
  onHold: number;
}
export interface AuditRow {
  id: string;
  at: string;
  /** A name for staff, or the kind of actor. */
  who: string;
  isStaff: boolean;
  action: AuditEntry['action'];
  entity: string;
  detail?: string;
  patient?: string;
}
export interface AuditFilter {
  action?: AuditEntry['action'];
  staffId?: string;
  before?: string;
}

const PAGE = 100;
/** Medical records are commonly kept for three years after the last visit. */
const RECORD_YEARS_MS = 3 * 365 * DAY_MS;

/** Patient rights under the data protection law, and the clinic's own rules for its data. */
export class PrivacyDesk extends Desk {
  /** Staff who can edit patients take requests, and administrators answer them. */
  async addRequest(patientId: string, kind: PrivacyRequest['kind'], note?: string): Promise<void> {
    if (!this.allows('patients.edit')) await this.require('privacy.manage', 'privacyRequests');
    const patient = await this.#patient(patientId);
    const [open] = await this.store.privacyRequests.list({ where: { patientId, kind, status: 'open' }, limit: 1 });
    if (open) throw new OfficeProblem('handled');
    const request = await this.store.privacyRequests.insert({ ...this.stamp(), patientId: patient.id, kind, note: note?.trim() ? this.textOf(note) : undefined, status: 'open' });
    await this.audit('create', 'privacyRequests', request.id, patientId, kind);
  }

  async requests(): Promise<RequestRow[]> {
    await this.require('privacy.manage', 'privacyRequests');
    const [requests, patients] = await Promise.all([this.store.privacyRequests.list({ descending: true }), this.allPatients()]);
    await this.audit('view', 'privacyRequests');
    return requests.flatMap((request) => {
      const patient = patients.get(request.patientId);
      return patient ? [{ id: request.id, patient: this.summary(patient), kind: request.kind, status: request.status, note: request.note, outcome: request.outcome, keptUntil: patient.hold?.until, at: request.createdAt }] : [];
    });
  }

  /** Everything the clinic holds about one patient, in a file they can keep. */
  async exportPatient(requestId: string): Promise<{ fileName: string; content: string }> {
    const request = await this.#request(requestId, 'export');
    const patient = await this.#patient(request.patientId);
    const where = { patientId: patient.id };
    const [clinic, doctors, consents, conversations, messages, visits, reports, documents, plans, bills, feedback] = await Promise.all([
      this.clinic(),
      this.store.doctors.list(),
      this.store.consents.list({ where }),
      this.store.conversations.list({ where }),
      this.store.messages.list({ where, orderBy: 'sentAt' }),
      this.store.appointments.list({ where, orderBy: 'startsAt' }),
      this.store.reports.list({ where }),
      this.store.documents.list({ where }),
      this.store.carePlans.list({ where }),
      this.store.invoices.list({ where }),
      this.store.feedback.list({ where }),
    ]);
    const doctor = (id: string) => doctors.find((item) => item.id === id)?.name;
    const content = {
      clinic: { name: clinic.name, phone: clinic.phone },
      exportedAt: this.now(),
      patient: { name: patient.name, phone: patient.phone, dateOfBirth: patient.dateOfBirth, language: patient.language, guardian: patient.guardian, insurer: patient.insurer, since: patient.createdAt },
      consents: consents.map(({ purpose, granted, channel, text, recordedAt }) => ({ purpose, granted, channel, text, recordedAt })),
      visits: visits.map((visit) => ({ doctor: doctor(visit.doctorId), startsAt: visit.startsAt, status: visit.status, type: visit.visitType })),
      messages: messages.map((message) => ({ at: message.sentAt, from: message.author.kind === 'patient' ? 'patient' : 'clinic', text: message.text })),
      // The files themselves are on the patient's page, because one can be 10 MB.
      reports: reports.map(({ title, status, createdAt }) => ({ title, status, addedAt: createdAt })),
      documents: documents.map(({ title, addedBy, createdAt }) => ({ title, addedBy, addedAt: createdAt })),
      followUps: plans.map((plan) => ({ doctor: doctor(plan.doctorId), kind: plan.kind, text: plan.text, dueAt: plan.dueAt, status: plan.status })),
      bills: bills.map(({ description, amountPaise, status, dueAt, paidAt }) => ({ description, rupees: amountPaise / 100, status, dueAt, paidAt })),
      feedback: feedback.map(({ rating, comment, createdAt }) => ({ rating, comment, at: createdAt })),
      conversationsStarted: conversations.map((conversation) => conversation.createdAt),
    };
    await this.audit('export', 'patients', patient.id, patient.id, 'Data requested by the patient');
    return { fileName: `patient-data-${istDateKey(this.clock.now())}.json`, content: JSON.stringify(content, undefined, 2) };
  }

  async checkErasure(requestId: string): Promise<ErasureCheck> {
    const request = await this.#request(requestId, 'erase');
    const now = this.clock.now();
    const { last, lastVisit, isInUse } = await activityOf(this.store, await this.#patient(request.patientId), now);
    const until = Math.max(Date.parse(last) + MIN_RETENTION_DAYS * DAY_MS, lastVisit === undefined ? 0 : Date.parse(lastVisit) + RECORD_YEARS_MS);
    return { isInUse, lastActivity: last, lastVisit, suggestedHold: until > now.getTime() ? istDateKey(new Date(until + DAY_MS)) : undefined };
  }

  /** Removes the patient's data for good. */
  async erase(requestId: string): Promise<void> {
    const request = await this.#request(requestId, 'erase', ['open', 'on_hold']);
    const patient = await this.#patient(request.patientId);
    if ((await activityOf(this.store, patient, this.clock.now())).isInUse) throw new OfficeProblem('in_use');
    await erasePatient(this.store, this.files, patient, this.clock.now());
    await this.#close(request, 'done');
    await this.audit('delete', 'patients', patient.id, patient.id, 'Erased at the patient\'s request');
  }

  /** Stops all messages now, and erases the record on the day the law no longer needs it. */
  async holdUntil(requestId: string, until: string, reason: string): Promise<void> {
    const request = await this.#request(requestId, 'erase', ['open', 'on_hold']);
    const patient = await this.#patient(request.patientId);
    if (until <= istDateKey(this.clock.now())) throw new OfficeProblem('past_time');
    const outcome = this.textOf(reason);
    await this.store.patients.update(patient.id, { hold: { until, reason: outcome }, optedOutAt: patient.optedOutAt ?? this.now(), updatedAt: this.now() });
    await this.store.privacyRequests.update(request.id, { status: 'on_hold', outcome, handledBy: this.staff.staffId, updatedAt: this.now() });
    await this.audit('update', 'patients', patient.id, patient.id, `Kept until ${until} by law, then erased`);
  }

  async closeRequest(requestId: string, isDone: boolean, outcome: string): Promise<void> {
    await this.require('privacy.manage', 'privacyRequests', requestId);
    const request = await this.store.privacyRequests.get(requestId);
    if (request?.status !== 'open') throw new OfficeProblem('handled');
    await this.#close(request, isDone ? 'done' : 'refused', this.textOf(outcome));
    await this.audit('update', 'privacyRequests', requestId, request.patientId, isDone ? 'Done' : 'Refused');
  }

  async consents(): Promise<ConsentSummary> {
    await this.require('privacy.manage', 'consents');
    const [patients, consents] = await Promise.all([this.store.patients.list(), this.store.consents.list({ orderBy: 'recordedAt' })]);
    const current = patients.filter((patient) => !patient.erasedAt);
    const ids = new Set(current.map((patient) => patient.id));
    const latest = new Map<string, Consent>();
    for (const consent of consents) if (ids.has(consent.patientId)) latest.set(`${consent.patientId}|${consent.purpose}`, consent);
    const count = (granted: boolean) => {
      const total = { care: 0, marketing: 0, guardian: 0 };
      for (const consent of latest.values()) if (consent.granted === granted) total[consent.purpose]++;
      return total;
    };
    return { patients: current.length, agreed: count(true), withdrawn: count(false), optedOut: current.filter((patient) => patient.optedOutAt).length, onHold: current.filter((patient) => patient.hold).length };
  }

  async clinic(): Promise<Clinic> {
    await this.require('privacy.manage', 'clinics');
    const [clinic] = await this.store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    return clinic;
  }

  async saveRetention(days: number): Promise<void> {
    const clinic = await this.clinic();
    if (!Number.isInteger(days) || days < MIN_RETENTION_DAYS) throw new OfficeProblem('retention_short');
    await this.store.clinics.update(clinic.id, { retentionDays: days, updatedAt: this.now() });
    await this.audit('update', 'clinics', clinic.id, undefined, `Records are kept for ${days} days`);
  }

  /** Changes the text people agree to from now on. Earlier consents keep the text they were given for. */
  async saveConsentTexts(texts: Clinic['consentTexts']): Promise<void> {
    const clinic = await this.clinic();
    await this.store.clinics.update(clinic.id, { consentTexts: texts, updatedAt: this.now() });
    await this.audit('update', 'clinics', clinic.id, undefined, 'Consent texts');
  }

  async auditLog({ action, staffId, before }: AuditFilter = {}): Promise<{ rows: AuditRow[]; staff: { id: string; name: string }[]; next?: string }> {
    await this.require('privacy.manage', 'auditLog');
    const [entries, staff, patients] = await Promise.all([this.store.auditLog.list({ where: action ? { action } : {}, descending: true }), this.store.staff.list({ orderBy: 'name' }), this.allPatients()]);
    const found = entries.filter((entry) => (before === undefined || entry.createdAt < before) && (staffId === undefined || (entry.actor.kind === 'staff' && entry.actor.staffId === staffId)));
    const page = found.slice(0, PAGE);
    await this.audit('view', 'auditLog');
    return {
      staff: staff.map(({ id, name }) => ({ id, name })),
      next: found.length > PAGE ? page.at(-1)?.createdAt : undefined,
      rows: page.map((entry) => {
        const { actor } = entry;
        const patient = entry.patientId === undefined ? undefined : patients.get(entry.patientId);
        return {
          id: entry.id,
          at: entry.createdAt,
          who: actor.kind === 'staff' ? (staff.find((person) => person.id === actor.staffId)?.name ?? actor.staffId) : actor.kind === 'agent' ? actor.agent : 'system',
          isStaff: actor.kind === 'staff',
          action: entry.action,
          entity: entry.entity,
          detail: entry.detail,
          patient: patient && `${maskName(patient.name)} ${patient.phone ? maskPhone(patient.phone) : ''}`.trim(),
        };
      }),
    };
  }

  async #patient(patientId: string): Promise<Patient> {
    const patient = await this.store.patients.get(patientId);
    if (!patient || patient.erasedAt) throw new OfficeProblem('not_yours');
    return patient;
  }

  async #request(requestId: string, kind: PrivacyRequest['kind'], statuses: readonly PrivacyRequest['status'][] = ['open', 'on_hold', 'done']): Promise<PrivacyRequest> {
    await this.require('privacy.manage', 'privacyRequests', requestId);
    const request = await this.store.privacyRequests.get(requestId);
    if (request?.kind !== kind || !statuses.includes(request.status)) throw new OfficeProblem('handled');
    return request;
  }

  async #close(request: PrivacyRequest, status: 'done' | 'refused', outcome?: string): Promise<void> {
    await this.store.privacyRequests.update(request.id, { status, outcome, handledBy: this.staff.staffId, closedAt: this.now(), updatedAt: this.now() });
  }
}
