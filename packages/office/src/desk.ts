import type { Pipeline, TemplateSync } from '@carecrew/agents';
import { MINUTE_MS, newId, type Clock, type ClinicRecordStamp, type Entities, type Message, type Patient } from '@carecrew/core';
import { AccessDenied, assertCan, can, canSeePatient, maskName, maskPhone, type Permission, type StaffIdentity } from '@carecrew/security';
import type { ClinicStore, FileStore, Repository, Store } from '@carecrew/store';

/** Mistakes and conflicts a person can fix. Screens translate the code, and the text is for logs and tests. */
const PROBLEMS = {
  not_yours: 'This does not exist or is not yours to see',
  handled: 'This has already been handled',
  text_length: 'Write between 1 and 4,000 characters',
  taken: 'That time has just been taken',
  not_booked: 'This visit is not booked any more',
  not_started: 'This visit has not started yet',
  other_doctor: 'This visit is with another doctor',
  doctor_away: 'This doctor is not available',
  file_type: 'Use a PDF, JPG or PNG file',
  file_size: 'This file is larger than 10 MB',
  no_file: 'This has no file yet',
  past_time: 'Choose a time in the future',
  future_birth_date: 'The date of birth is in the future',
  doctor_only: 'Only a doctor can add this',
  amount: 'Enter an amount above zero',
  nothing_due: 'There is nothing to pay on this bill',
  close_emergency_first: 'Close the emergency first. The agents stay paused until then',
  phone_exists: 'Another patient already has this number',
  invalid: 'Some details are missing or not valid',
  always_on: 'Safety and Supervisor are always on and cannot be changed',
  has_visits: 'This doctor still has booked visits. Move or cancel them first',
  sessions_overlap: 'Two sittings on the same day overlap',
  email_exists: 'Someone already uses this email address',
  last_admin: 'At least one administrator must stay active',
  template_values: 'Keep each value once, with words before, after and between the values',
  template_length: 'Write between 1 and 1,024 characters',
  whatsapp_unavailable: 'WhatsApp did not answer. Try again in a few minutes',
  template_content: 'The Supervisor would stop this wording. Remove medical words, results and offers',
  in_use: 'This patient has a booked visit or an unpaid bill. Settle it first',
  retention_short: 'The law needs records to be kept for at least one year',
  backup_unreadable: 'This is not a CareCrew backup, or it was made with another encryption key',
  backup_other_clinic: 'This backup belongs to another clinic',
} as const;
export type Problem = keyof typeof PROBLEMS;
export class OfficeProblem extends Error {
  readonly problem: Problem;
  constructor(problem: Problem) {
    super(PROBLEMS[problem]);
    this.name = 'OfficeProblem';
    this.problem = problem;
  }
}

export interface PatientSummary {
  id: string;
  name: string;
  /** Missing until someone who hides their number on WhatsApp shares it. */
  phone?: string;
}

export interface DeskOptions {
  store: Store;
  clock: Clock;
  pipeline: Pipeline;
  staff: StaffIdentity;
  /** Missing while WhatsApp is simulated. */
  templateSync?: TemplateSync;
}

/** How many finished records a list shows. Everything that still needs someone is always shown. */
export const LATEST = 100;
const BATCH = 500;
/** As the start of a range, this finds every record where the field is set. */
export const EVER = new Date(0).toISOString();

/** Open screens refresh themselves, so the same person seeing the same thing again counts as one view for a while. */
const SAME_VIEW_MS = 10 * MINUTE_MS;
const recentViews = new WeakMap<Store, Map<string, number>>();

/** What every part of the office shares: the signed-in person, role checks, masking and the audit log. */
export class Desk {
  protected readonly store: ClinicStore;
  protected readonly files: FileStore;
  protected readonly clock: Clock;
  protected readonly pipeline: Pipeline;
  protected readonly staff: StaffIdentity;
  protected readonly templateSync: TemplateSync | undefined;
  readonly #views: Map<string, number>;

  constructor(options: DeskOptions) {
    this.#views = recentViews.get(options.store) ?? new Map<string, number>();
    recentViews.set(options.store, this.#views);
    // The clinic always comes from the signed-in person, never from a request.
    this.store = options.store.forClinic(options.staff.clinicId);
    this.files = options.store.files;
    this.clock = options.clock;
    this.pipeline = options.pipeline;
    this.staff = options.staff;
    this.templateSync = options.templateSync;
  }

  allows(permission: Permission): boolean {
    return can(this.staff, permission);
  }

  protected stamp(): ClinicRecordStamp {
    return { id: newId(), clinicId: this.staff.clinicId, createdAt: this.now(), updatedAt: this.now() };
  }

  protected now(): string {
    return this.clock.now().toISOString();
  }

  protected textOf(text: string): string {
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 4_000) throw new OfficeProblem('text_length');
    return trimmed;
  }

  protected async require(permission: Permission, entity: string, entityId?: string): Promise<void> {
    try {
      assertCan(this.staff, permission);
    } catch (error) {
      if (error instanceof AccessDenied) await this.audit('denied', entity, entityId, undefined, permission);
      throw error;
    }
  }

  protected async audit(action: Entities['auditLog']['action'], entity: string, entityId?: string, patientId?: string, detail?: string): Promise<void> {
    const now = this.now();
    if (action === 'view') {
      const key = JSON.stringify([this.staff.clinicId, this.staff.staffId, entity, entityId, detail]);
      const last = this.#views.get(key);
      if (last !== undefined && Date.parse(now) - last < SAME_VIEW_MS) return;
      this.#views.set(key, Date.parse(now));
    }
    await this.store.auditLog.insert({
      id: newId(),
      clinicId: this.staff.clinicId,
      createdAt: now,
      updatedAt: now,
      actor: { kind: 'staff', staffId: this.staff.staffId },
      action,
      entity,
      entityId,
      patientId,
      detail,
    });
  }

  protected summary(patient: Patient): PatientSummary {
    const full = this.allows('patients.view_contact');
    return { id: patient.id, name: full ? patient.name : maskName(patient.name), phone: full ? patient.phone : patient.phone && maskPhone(patient.phone) };
  }

  protected readable(message: Message): string | undefined {
    return message.clinical !== true || this.allows('clinical.view') ? message.text : undefined;
  }

  /** The patients with these ids. Screens ask only for those they show, because a clinic can have many thousands. */
  protected async patientsWith(ids: Iterable<string>): Promise<Map<string, Patient>> {
    const patients = await this.store.patients.list({ oneOf: { id: [...new Set(ids)] } });
    return new Map(patients.map((patient) => [patient.id, patient]));
  }

  /** Those of a doctor who booked with them or are in their care. Without ids, this looks at every patient. */
  protected async ownPatientIds(ids?: Iterable<string>): Promise<Set<string>> {
    const { doctorId } = this.staff;
    if (doctorId === undefined) return new Set();
    const options = { where: { doctorId }, oneOf: { patientId: ids && [...new Set(ids)] } };
    const [visits, plans] = await Promise.all([this.store.appointments.list(options), this.store.carePlans.list(options)]);
    return new Set([...visits, ...plans].map((record) => record.patientId));
  }

  /** Doctors see their own patients. Everyone else with access sees the whole clinic. */
  protected async visiblePatients(ids?: Iterable<string>): Promise<Map<string, Patient>> {
    const wanted = ids && [...new Set(ids)];
    const { role, doctorId } = this.staff;
    const [patients, own] = await Promise.all([this.store.patients.list({ oneOf: { id: wanted } }), role === 'doctor' ? this.ownPatientIds(wanted) : new Set<string>()]);
    const visible = patients.filter((patient) => !patient.erasedAt && canSeePatient(this.staff, patient, doctorId !== undefined && own.has(patient.id) ? [doctorId] : []));
    return new Map(visible.map((patient) => [patient.id, patient]));
  }

  /**
   * One page of a long list, newest first. `matches` is for what the database cannot compare. The next page starts
   * before the time of the last record, so a page never ends between two records of the same moment.
   */
  protected async newest<T extends ClinicRecordStamp>(records: Repository<T>, size: number, { where, before, matches = () => true }: { where?: Partial<T>; before?: string; matches?: (record: T) => boolean }): Promise<{ rows: T[]; next?: string }> {
    const found: T[] = [];
    let end = before;
    for (let isLast = false; !isLast && found.length <= size; ) {
      const batch = await records.list({ where, until: { createdAt: end } as Partial<T>, descending: true, limit: BATCH });
      isLast = batch.length < BATCH;
      const whole = isLast ? batch : batch.filter((record) => record.createdAt !== batch.at(-1)?.createdAt);
      const part = whole.length > 0 ? whole : batch;
      end = part.at(-1)?.createdAt;
      found.push(...part.filter(matches));
    }
    const following = found[size]?.createdAt;
    if (following === undefined) return { rows: found };
    const page = found.slice(0, size);
    const whole = page.filter((record) => record.createdAt !== following);
    const rows = whole.length > 0 ? whole : page;
    return { rows, next: rows.at(-1)?.createdAt };
  }

  /** The patient, if this person may see them. The refusal is recorded. */
  protected async openPatient(patientId: string): Promise<Patient> {
    const patient = (await this.visiblePatients([patientId])).get(patientId);
    if (!patient) {
      await this.audit('denied', 'patients', patientId);
      throw new OfficeProblem('not_yours');
    }
    return patient;
  }
}
