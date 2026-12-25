import { entitySchemas, type Entities, type EntityName, type Patient } from '@carecrew/core';
import type { Cipher } from '@carecrew/security';
import { erasePatient } from './erasure';
import { MemoryFileStore } from './files';
import { InMemoryStore } from './memory';
import type { ClinicRecords, FileStore, Store } from './types';

const CONTEXT = 'carecrew:backup';
const FORMAT = 1;
const ENTITY_NAMES = Object.keys(entitySchemas) as EntityName[];

/** Everything one clinic has, including its files. */
export interface ClinicBackup {
  format: typeof FORMAT;
  clinicId: string;
  madeAt: string;
  records: ClinicRecords;
  files: { key: string; content: string }[];
}

type WithFile = Pick<Entities['reports'], 'fileKey'>;
const fileKeysOf = (records: ClinicRecords): string[] => [...records.reports, ...records.documents].flatMap(({ fileKey }: WithFile) => (fileKey === undefined ? [] : [fileKey]));

async function readRecords(store: Store, clinicId: string): Promise<ClinicRecords> {
  const clinic = store.forClinic(clinicId);
  return Object.fromEntries(await Promise.all(ENTITY_NAMES.map(async (name) => [name, await clinic[name].list()]))) as ClinicRecords;
}

/** Copies one clinic over another store's copy of it, with its files. The old records stay if anything goes wrong. */
export async function copyClinic(from: Store, to: Store, clinicId: string): Promise<void> {
  const [records, old] = await Promise.all([readRecords(from, clinicId), readRecords(to, clinicId)]);
  const added = new Map<string, string>();
  const remove = async (files: FileStore, keys: Iterable<string>) => {
    for (const key of keys) await files.delete(clinicId, key);
  };
  try {
    for (const key of fileKeysOf(records)) {
      const content = await from.files.get(clinicId, key);
      if (content) added.set(key, await to.files.put(clinicId, content));
    }
    const moved = <T extends WithFile>(rows: T[]): T[] => rows.map((row) => (row.fileKey === undefined ? row : { ...row, fileKey: added.get(row.fileKey) ?? row.fileKey }));
    await to.replaceClinic(clinicId, { ...records, reports: moved(records.reports), documents: moved(records.documents) });
  } catch (error) {
    await remove(to.files, added.values());
    throw error;
  }
  await remove(to.files, fileKeysOf(old));
}

export async function readBackup(store: Store, clinicId: string, now: Date): Promise<ClinicBackup> {
  const records = await readRecords(store, clinicId);
  const files: ClinicBackup['files'] = [];
  for (const key of fileKeysOf(records)) {
    const content = await store.files.get(clinicId, key);
    if (content) files.push({ key, content: Buffer.from(content).toString('base64') });
  }
  return { format: FORMAT, clinicId, madeAt: now.toISOString(), records, files };
}

/** Only an app with the same encryption key can open the result. */
export const sealBackup = (backup: ClinicBackup, cipher: Cipher): string => cipher.encrypt(JSON.stringify(backup), CONTEXT);

/** Returns nothing if the file is damaged, is not a backup, or was made with another encryption key. */
export function openBackup(content: string, cipher: Cipher): ClinicBackup | undefined {
  try {
    const backup = JSON.parse(cipher.decrypt(content.trim(), CONTEXT)) as ClinicBackup;
    if (backup.format !== FORMAT) return undefined;
    // A backup from an older version has no list for record types added later.
    return { ...backup, records: Object.fromEntries(ENTITY_NAMES.map((name) => [name, backup.records[name] ?? []])) as unknown as ClinicRecords };
  } catch {
    return undefined;
  }
}

const missing = <T extends { id: string }>(rows: readonly T[], from: readonly T[]): T[] => {
  const known = new Set(from.map((row) => row.id));
  return rows.filter((row) => !known.has(row.id));
};

/**
 * Puts a backup back. What people decided after it was made still counts: erased patients stay erased, STOP stays STOP,
 * consents and the audit log are only added to, and staff accounts keep the access they have now.
 */
export async function restoreBackup(store: Store, backup: ClinicBackup, now: Date): Promise<void> {
  const { clinicId, files } = backup;
  const time = now.toISOString();
  const [current, records] = [await readRecords(store, clinicId), backup.records];
  const later = new Map(current.patients.map((patient) => [patient.id, patient]));
  const emails = new Set(current.staff.map((person) => person.email.toLowerCase()));
  const kept = (patient: Patient): Patient => {
    const known = later.get(patient.id);
    return known ? { ...patient, optedOutAt: known.optedOutAt ?? patient.optedOutAt, hold: known.hold ?? patient.hold } : patient;
  };
  const patientIds = new Set(records.patients.map((patient) => patient.id));

  const draft = new InMemoryStore(new MemoryFileStore(files.map(({ key, content }) => ({ clinicId, key, content: Buffer.from(content, 'base64') }))));
  await draft.replaceClinic(clinicId, {
    ...records,
    patients: records.patients.map(kept),
    consents: [...records.consents, ...missing(current.consents, records.consents).filter((consent) => patientIds.has(consent.patientId))],
    auditLog: [...records.auditLog, ...missing(current.auditLog, records.auditLog)],
    // An old backup must not give access back to someone who has left.
    staff: [...current.staff, ...missing(records.staff, current.staff).filter((person) => !emails.has(person.email.toLowerCase())).map((person) => ({ ...person, active: current.staff.length === 0 && person.active }))],
    // Work that was due before today has been done already, or is too old to send.
    jobs: records.jobs.map((job) => (job.status === 'running' || (job.status === 'waiting' && job.runAt <= time) ? { ...job, status: 'cancelled' as const, lockedUntil: undefined } : job)),
  });
  const clinic = draft.forClinic(clinicId);
  for (const patient of await clinic.patients.list()) {
    if (later.get(patient.id)?.erasedAt && !patient.erasedAt) await erasePatient(clinic, draft.files, patient, now);
  }
  await copyClinic(draft, store, clinicId);
}
