import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS } from '@carecrew/core';
import { AccessDenied, Cipher } from '@carecrew/security';
import type { StaffIdentity } from '@carecrew/security';
import { BackupDesk, PrivacyDesk, SetupDesk } from '../src/index';
import { openOffice } from './open-office';

let office: Awaited<ReturnType<typeof openOffice>>;
let clinicId: string;
beforeEach(async () => {
  office = await openOffice();
  clinicId = (await office.clinic.clinics.list())[0]!.id;
});
const problem = (code: string) => expect.objectContaining({ problem: code }) as unknown;
const backups = (role: StaffIdentity['role'] = 'admin', cipher = office.services.cipher, clinic = clinicId) =>
  new BackupDesk({ ...office.services, pipeline: office.pipeline, cipher, staff: { staffId: `${clinic}-${role}`, clinicId: clinic, role } });

describe('backups', () => {
  it('puts back every record and file', async () => {
    const [report] = await office.clinic.reports.list({ where: { status: 'ready' } });
    const file = await office.services.store.files.get(clinicId, report!.fileKey!);
    const before = await office.clinic.patients.list();
    const { fileName, content } = await backups().make();
    expect(fileName).toBe('carecrew-backup-2026-12-25.enc');
    // Long enough that encrypted text cannot contain it by chance.
    for (const text of [content, Buffer.from(content.slice(3), 'base64url').toString('latin1')]) expect(text).not.toMatch(/"patients"|clinicId|createdAt/);

    await office.desk(SetupDesk, 'manager').saveKnowledge({ kind: 'faq', title: 'Added later', body: 'x' });
    await office.clinic.reports.delete(report!.id);
    await office.services.store.files.delete(clinicId, report!.fileKey!);
    office.clock.advanceBy(DAY_MS);
    await backups().restore(content);

    expect(await office.clinic.patients.list()).toEqual(before);
    expect((await office.clinic.knowledge.list()).some((entry) => entry.title === 'Added later')).toBe(false);
    const again = await office.clinic.reports.get(report!.id);
    expect(await office.services.store.files.get(clinicId, again!.fileKey!)).toEqual(file);
    const actions = (await office.clinic.auditLog.list()).map((entry) => entry.detail);
    expect(actions).toEqual(expect.arrayContaining(['Backup of the whole clinic', 'Added later', expect.stringContaining('put back')]));
  });

  it('never brings back an erased patient, a stopped message or old access', async () => {
    const privacy = office.desk(PrivacyDesk, 'admin');
    const [erased, stopped] = await freePatients();
    const { content } = await backups().make();
    await privacy.addRequest(erased!.id, 'erase');
    await privacy.erase((await privacy.requests())[0]!.id);
    office.clock.advanceBy(1000);
    await office.clinic.patients.update(stopped!.id, { optedOutAt: office.clock.now().toISOString() });
    await office.clinic.staff.update(`${clinicId}-nurse`, { active: false });

    await backups().restore(content);
    expect(await office.clinic.patients.get(erased!.id)).toMatchObject({ name: 'Erased patient' });
    expect(await office.clinic.messages.list({ where: { patientId: erased!.id } })).toEqual([]);
    expect((await office.clinic.patients.get(stopped!.id))?.optedOutAt).toBeDefined();
    expect((await office.clinic.staff.get(`${clinicId}-nurse`))?.active).toBe(false);
  });

  it('does not send old reminders again', async () => {
    const { content } = await backups().make();
    office.clock.advanceBy(3 * DAY_MS);
    await office.pipeline.queue.runDue();
    const sent = office.channel.sent.length;
    await backups().restore(content);
    await office.pipeline.queue.runDue();
    expect(office.channel.sent).toHaveLength(sent);
  });

  it('refuses a damaged file, another key, another clinic and other roles, and changes nothing', async () => {
    const { content } = await backups().make();
    const before = await office.clinic.patients.list();
    await expect(backups().restore(`${content.slice(0, -8)}AAAAAAA=`)).rejects.toEqual(problem('backup_unreadable'));
    await expect(backups().restore('not a backup')).rejects.toEqual(problem('backup_unreadable'));
    await expect(backups('admin', new Cipher(randomBytes(32).toString('base64'))).restore(content)).rejects.toEqual(problem('backup_unreadable'));
    await expect(backups('admin', office.services.cipher, 'demo-lab').restore(content)).rejects.toEqual(problem('backup_other_clinic'));
    for (const role of ['receptionist', 'nurse', 'doctor', 'billing', 'manager'] as const) {
      await expect(backups(role).make()).rejects.toThrow(AccessDenied);
      await expect(backups(role).restore(content)).rejects.toThrow(AccessDenied);
    }
    expect(await office.clinic.patients.list()).toEqual(before);
  });
});

/** Patients without a booked visit or an unpaid bill, who can be erased. */
async function freePatients() {
  const [visits, bills, messages] = await Promise.all([office.clinic.appointments.list({ where: { status: 'booked' } }), office.clinic.invoices.list({ where: { status: 'due' } }), office.clinic.messages.list()]);
  const busy = new Set([...visits, ...bills].map((record) => record.patientId));
  const wrote = new Set(messages.map((message) => message.patientId));
  return (await office.clinic.patients.list()).filter((patient) => !busy.has(patient.id) && wrote.has(patient.id));
}
