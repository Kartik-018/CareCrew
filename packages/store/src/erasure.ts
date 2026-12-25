import { DAY_MS, istDateKey, type Clinic, type Entities, type Patient } from '@carecrew/core';
import type { ClinicStore, FileStore } from './types';

/** Valid as a number, but no phone can have it. */
const NO_PHONE = '+910000000000';
const PERSONAL = ['messages', 'approvals', 'handoffs', 'emergencyAlerts', 'waitlist', 'documents', 'reports', 'links', 'carePlans', 'feedback', 'appointments', 'conversations'] as const;

export interface PatientActivity {
  /** The last time anything happened with this patient. */
  last: string;
  lastVisit?: string;
  /** A booked visit or an unpaid bill. The record is still needed, so it is not erased. */
  isInUse: boolean;
}

export async function activityOf(store: ClinicStore, patient: Patient, now: Date): Promise<PatientActivity> {
  const where = { patientId: patient.id };
  const [messages, visits, reports, bills, plans] = await Promise.all([
    store.messages.list({ where, orderBy: 'sentAt', descending: true, limit: 1 }),
    store.appointments.list({ where, orderBy: 'startsAt', descending: true }),
    store.reports.list({ where, orderBy: 'createdAt', descending: true, limit: 1 }),
    store.invoices.list({ where }),
    store.carePlans.list({ where, orderBy: 'dueAt', descending: true, limit: 1 }),
  ]);
  const past = visits.filter((visit) => visit.startsAt <= now.toISOString());
  const times = [patient.createdAt, messages[0]?.sentAt, past[0]?.startsAt, reports[0]?.createdAt, plans[0]?.dueAt, ...bills.map((bill) => bill.paidAt ?? bill.createdAt)];
  return {
    last: times.filter((time) => time !== undefined).sort().at(-1) ?? patient.createdAt,
    lastVisit: past.find((visit) => visit.status === 'completed')?.startsAt,
    isInUse: bills.some((bill) => bill.status === 'due') || visits.some((visit) => visit.status === 'booked' && visit.startsAt > now.toISOString()),
  };
}

/**
 * Removes everything that says who the patient is or anything about their health, including files. Bills stay for the
 * accounts and consents stay as proof, both without a name.
 */
export async function erasePatient(store: ClinicStore, files: FileStore, patient: Patient, now: Date): Promise<void> {
  const where = { patientId: patient.id };
  for (const conversation of await store.conversations.list({ where })) {
    for (const run of await store.agentRuns.list({ where: { conversationId: conversation.id } })) await store.agentRuns.delete(run.id);
  }
  const stored: Pick<Entities['reports'], 'fileKey'>[] = [...(await store.reports.list({ where })), ...(await store.documents.list({ where }))];
  for (const { fileKey } of stored) if (fileKey) await files.delete(patient.clinicId, fileKey);
  for (const name of PERSONAL) {
    const table = store[name] as ClinicStore['messages'];
    for (const record of await table.list({ where })) await table.delete(record.id);
  }
  // A description such as "Skin biopsy" says something about health, so only the amount and dates stay.
  for (const bill of await store.invoices.list({ where })) await store.invoices.update(bill.id, { description: 'Erased', updatedAt: now.toISOString() });
  for (const request of await store.privacyRequests.list({ where })) await store.privacyRequests.update(request.id, { note: undefined, updatedAt: now.toISOString() });
  await store.patients.update(patient.id, {
    name: 'Erased patient',
    phone: NO_PHONE,
    whatsappId: undefined,
    dateOfBirth: undefined,
    guardian: undefined,
    insurer: undefined,
    phoneVerifiedAt: undefined,
    hold: undefined,
    optedOutAt: patient.optedOutAt ?? now.toISOString(),
    erasedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });
}

export interface CleanUpResult {
  patients: number;
  messages: number;
  logs: number;
}

/** Applies the clinic's retention setting. Records that are still in use or under a hold are kept. */
export async function cleanUp(store: ClinicStore, files: FileStore, clinic: Clinic, now: Date): Promise<CleanUpResult> {
  const limit = new Date(now.getTime() - clinic.retentionDays * DAY_MS).toISOString();
  const today = istDateKey(now);
  const result: CleanUpResult = { patients: 0, messages: 0, logs: 0 };
  for (const patient of await store.patients.list()) {
    if (patient.erasedAt) continue;
    const { last, isInUse } = await activityOf(store, patient, now);
    const isDue = patient.hold ? patient.hold.until <= today : last < limit;
    if (!isDue || isInUse) continue;
    await erasePatient(store, files, patient, now);
    for (const request of await store.privacyRequests.list({ where: { patientId: patient.id, status: 'on_hold' } })) {
      await store.privacyRequests.update(request.id, { status: 'done', closedAt: now.toISOString(), updatedAt: now.toISOString() });
    }
    result.patients++;
  }
  for (const message of await store.messages.list({ orderBy: 'sentAt' })) {
    if (message.sentAt >= limit) break;
    await store.messages.delete(message.id);
    result.messages++;
  }
  for (const name of ['agentRuns', 'auditLog', 'jobs'] as const) {
    const table = store[name] as ClinicStore['agentRuns'];
    for (const record of await table.list({ orderBy: 'createdAt' })) {
      if (record.createdAt >= limit) break;
      // A job still waiting was planned long ago for a day that has not come yet.
      if (name === 'jobs' && (record as unknown as Entities['jobs']).status === 'waiting') continue;
      await table.delete(record.id);
      result.logs++;
    }
  }
  return result;
}
