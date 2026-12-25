import { istDateKey } from '@carecrew/core';
import type { Cipher } from '@carecrew/security';
import { openBackup, readBackup, restoreBackup, sealBackup, type Store } from '@carecrew/store';
import { Desk, OfficeProblem, type DeskOptions } from './desk';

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
    await this.audit('export', 'clinics', this.staff.clinicId, undefined, 'Backup of the whole clinic');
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
    await this.audit('update', 'clinics', this.staff.clinicId, undefined, `Backup from ${backup.madeAt} put back`);
    return backup.madeAt;
  }
}
