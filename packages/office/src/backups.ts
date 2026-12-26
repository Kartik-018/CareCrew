import type { Pipeline } from '@carecrew/agents';
import { istDateKey, newId, type Clock, type Entities } from '@carecrew/core';
import type { Cipher } from '@carecrew/security';
import { openBackup, readBackup, restoreBackup, sealBackup, type ClinicBackup, type Store } from '@carecrew/store';
import { Desk, OfficeProblem, type DeskOptions } from './desk';

const MADE = 'Backup of the whole clinic';
const putBack = ({ madeAt }: ClinicBackup) => `Backup from ${madeAt} put back`;

/** An encrypted copy of the whole clinic, and putting one back. */
export class BackupDesk extends Desk {
  readonly #all: Store;
  readonly #cipher: Cipher;

  constructor(options: DeskOptions & { cipher: Cipher }) {
    super(options);
    this.#all = options.store;
    this.#cipher = options.cipher;
  }

  async make(): Promise<{ fileName: string; content: string }> {
    await this.require('privacy.manage', 'clinics');
    const now = this.clock.now();
    const content = sealBackup(await readBackup(this.#all, this.staff.clinicId, now), this.#cipher);
    await this.audit('export', 'clinics', this.staff.clinicId, undefined, MADE);
    return { fileName: `carecrew-backup-${istDateKey(now)}.enc`, content };
  }

  /** Returns the time the backup was made. */
  async restore(content: string): Promise<string> {
    await this.require('privacy.manage', 'clinics');
    const backup = openBackup(content, this.#cipher);
    if (!backup) throw new OfficeProblem('backup_unreadable');
    if (backup.clinicId !== this.staff.clinicId) throw new OfficeProblem('backup_other_clinic');
    await restoreBackup(this.#all, backup, this.clock.now());
    await this.pipeline.outreach.scheduleCleanUp(this.staff.clinicId);
    await this.audit('update', 'clinics', this.staff.clinicId, undefined, putBack(backup));
    return backup.madeAt;
  }
}

interface Tools {
  store: Store;
  clock: Clock;
  cipher: Cipher;
}

/** The same for whoever runs the server, from the command line. Nobody is signed in there, so the log says "system". */
async function logAsSystem({ store, clock }: Tools, clinicId: string, action: Entities['auditLog']['action'], detail: string): Promise<void> {
  const now = clock.now().toISOString();
  await store.forClinic(clinicId).auditLog.insert({ id: newId(), clinicId, createdAt: now, updatedAt: now, actor: { kind: 'system' }, action, entity: 'clinics', entityId: clinicId, detail });
}

export async function exportClinic(tools: Tools, clinicId: string): Promise<string> {
  const content = sealBackup(await readBackup(tools.store, clinicId, tools.clock.now()), tools.cipher);
  await logAsSystem(tools, clinicId, 'export', `${MADE}, from the command line`);
  return content;
}

/** Also works on an empty server, for example after moving to another host. */
export async function importClinic(tools: Tools & { pipeline: Pipeline }, backup: ClinicBackup): Promise<void> {
  await restoreBackup(tools.store, backup, tools.clock.now());
  await tools.pipeline.outreach.scheduleCleanUp(backup.clinicId);
  await logAsSystem(tools, backup.clinicId, 'update', `${putBack(backup)}, from the command line`);
}
