import { beforeEach, describe, expect, it } from 'vitest';
import { ALWAYS_ON, DAY_MS, fromIst } from '@carecrew/core';
import { demoPhone } from '@carecrew/demo';
import { AccessDenied } from '@carecrew/security';
import { LogDesk, OfficeProblem, PatientDesk, PrivacyDesk, SetupDesk, type AgentChoices, type DoctorInput } from '../src/index';
import { openOffice } from './open-office';

let office: Awaited<ReturnType<typeof openOffice>>;
beforeEach(async () => {
  office = await openOffice();
});
const problem = (code: string) => expect.objectContaining({ problem: code }) as unknown;
const choices: AgentChoices = { enabled: true, autonomy: 'auto_safe', tone: 'warm' };

describe('agents screen', () => {
  it('lets a manager change an agent, and the change works at once', async () => {
    const setup = office.desk(SetupDesk, 'manager');
    expect(await setup.agents()).toHaveLength(10);
    await setup.saveAgent('front_desk', { ...choices, enabled: false });
    expect((await setup.agents()).find((card) => card.agent === 'front_desk')?.enabled).toBe(false);
    const before = office.channel.sent.length;
    await office.say(3, 'clinic ka address bhejo');
    expect(office.channel.sent.slice(before).map((message) => message.text).join()).not.toContain('Example Road');
  });

  it.each(ALWAYS_ON)('cannot change %s, and records the attempt', async (agent) => {
    for (const role of ['manager', 'admin'] as const) {
      await expect(office.desk(SetupDesk, role).saveAgent(agent, { ...choices, enabled: false })).rejects.toEqual(problem('always_on'));
    }
    expect(await office.clinic.auditLog.list({ where: { action: 'denied', entity: 'agentSettings' } })).toHaveLength(2);
  });

  it('counts every checked message as work of the Supervisor', async () => {
    const supervisor = (await office.desk(SetupDesk, 'manager').agents()).find((card) => card.agent === 'supervisor');
    const checked = (await office.clinic.agentRuns.list()).filter((run) => ['send', 'needs_approval', 'block'].includes(run.decision));
    expect(supervisor?.runs).toBe(checked.length);
    expect(supervisor?.recent).toHaveLength(5);
  });

  it('is closed to everyone but managers and administrators', async () => {
    for (const role of ['receptionist', 'nurse', 'doctor', 'billing'] as const) {
      const setup = office.desk(SetupDesk, role);
      await expect(setup.agents()).rejects.toThrow(AccessDenied);
      await expect(setup.saveAgent('billing', choices)).rejects.toThrow(AccessDenied);
      await expect(setup.templates()).rejects.toThrow(AccessDenied);
      await expect(setup.saveKnowledge({ kind: 'faq', title: 'a', body: 'b' })).rejects.toThrow(AccessDenied);
    }
  });
});

describe('knowledge and templates', () => {
  it('uses a new knowledge entry in the next answer', async () => {
    const setup = office.desk(SetupDesk, 'manager');
    await setup.saveKnowledge({ kind: 'service', title: 'Physiotherapy', body: 'Physiotherapy is by appointment.', pricePaise: 45_000 });
    const before = office.channel.sent.length;
    await office.say(3, 'what services do you have');
    expect(office.channel.sent.slice(before).map((message) => message.text).join()).toContain('Physiotherapy: ₹450');
    const entry = (await setup.knowledge()).find((item) => item.title === 'Physiotherapy')!;
    await setup.deleteKnowledge(entry.id);
    expect((await setup.knowledge()).some((item) => item.id === entry.id)).toBe(false);
  });

  it('keeps the old wording until the new one is approved', async () => {
    const setup = office.desk(SetupDesk, 'manager');
    const row = async () => (await setup.templates()).find((item) => item.name === 'report_ready' && item.language === 'en')!;
    const { id, body } = await row();
    await expect(setup.proposeTemplate(id, 'Your report is ready at {{1}}')).rejects.toEqual(problem('template_values'));
    await expect(setup.proposeTemplate(id, 'Good news from {{1}}: your report is normal.')).rejects.toEqual(problem('template_content'));
    await setup.proposeTemplate(id, 'Hello from {{1}}: your report has arrived.');
    expect(await row()).toMatchObject({ body, approval: 'approved', proposed: { status: 'pending' } });
    await setup.decideTemplate(id, false);
    expect(await row()).toMatchObject({ body, proposed: { status: 'rejected' } });
    await setup.proposeTemplate(id, 'Hello from {{1}}: your report has arrived.');
    await setup.decideTemplate(id, true);
    expect(await row()).toMatchObject({ body: 'Hello from {{1}}: your report has arrived.', approval: 'approved', proposed: undefined });
  });
});

describe('clinic, doctors and staff', () => {
  const doctorInput = async (id: string): Promise<DoctorInput> => (await office.clinic.doctors.get(id))!;

  it('warns about visits on a new day off, and keeps a doctor who still has visits', async () => {
    const setup = office.desk(SetupDesk, 'manager');
    const now = office.clock.now().toISOString();
    const visit = (await office.clinic.appointments.list({ where: { status: 'booked' }, orderBy: 'startsAt' })).find((item) => item.startsAt > now)!;
    const day = new Date(Date.parse(visit.startsAt) + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const input = await doctorInput(visit.doctorId);
    expect((await setup.saveDoctor({ ...input, leaveDays: [day] }, visit.doctorId)).visitsOnLeave).toBeGreaterThan(0);
    await expect(setup.saveDoctor({ ...input, active: false }, visit.doctorId)).rejects.toEqual(problem('has_visits'));
  });

  it('refuses two sittings that overlap', async () => {
    const input = await doctorInput('demo-dr-rao');
    const sessions = [{ weekday: 1, hours: { start: '09:00', end: '12:00' }, breaks: [] }, { weekday: 1, hours: { start: '11:00', end: '13:00' }, breaks: [] }];
    await expect(office.desk(SetupDesk, 'manager').saveDoctor({ ...input, sessions }, 'demo-dr-rao')).rejects.toEqual(problem('sessions_overlap'));
  });

  it('keeps at least one administrator and one account per email address', async () => {
    const setup = office.desk(SetupDesk, 'admin');
    const admin = (await setup.staffList()).find((person) => person.role === 'admin')!;
    await expect(setup.saveStaff({ ...admin, active: false }, admin.id)).rejects.toEqual(problem('last_admin'));
    await expect(setup.saveStaff({ ...admin, role: 'manager' }, admin.id)).rejects.toEqual(problem('last_admin'));
    await expect(setup.saveStaff({ ...admin, name: 'Someone Demo', email: admin.email.toUpperCase() })).rejects.toEqual(problem('email_exists'));
    await expect(setup.saveStaff({ name: 'Dr. Demo', email: 'new@demo.example', role: 'doctor', onDuty: true, active: true })).rejects.toEqual(problem('invalid'));
    await expect(office.desk(SetupDesk, 'manager').staffList()).rejects.toThrow(AccessDenied);
  });

  it('shows the demo clinic as fully set up', async () => {
    expect(Object.values(await office.desk(SetupDesk, 'admin').progress())).not.toContain(false);
  });
});

describe('privacy centre', () => {
  const idOf = async (index: number) => (await office.clinic.patients.list({ where: { phone: demoPhone(index) } }))[0]!.id;
  const request = async (patientId: string, kind: 'export' | 'erase' | 'correct') => {
    await office.desk(PrivacyDesk, 'receptionist').addRequest(patientId, kind, 'Asked at the desk');
    return (await office.desk(PrivacyDesk, 'admin').requests()).find((row) => row.patient.id === patientId && row.kind === kind)!;
  };

  it('exports what the clinic holds, and records it', async () => {
    const patientId = await idOf(1);
    const { id } = await request(patientId, 'export');
    const { content } = await office.desk(PrivacyDesk, 'admin').exportPatient(id);
    const data = JSON.parse(content) as { patient: { phone: string }; messages: { text: string }[] };
    expect(data.patient.phone).toBe(demoPhone(1));
    expect(data.messages.length).toBeGreaterThan(1);
    expect(await office.clinic.auditLog.list({ where: { action: 'export', patientId } })).toHaveLength(1);
    for (const role of ['receptionist', 'doctor', 'manager'] as const) await expect(office.desk(PrivacyDesk, role).exportPatient(id)).rejects.toThrow(AccessDenied);
  });

  it('erases everything personal, including files, and hides the patient from every list', async () => {
    const { clinic, services, desk } = office;
    const report = (await clinic.reports.list()).find((item) => item.fileKey)!;
    const patient = (await clinic.patients.get(report.patientId))!;
    // Settle what is open first, as the screen asks.
    for (const bill of await clinic.invoices.list({ where: { patientId: patient.id, status: 'due' } })) await clinic.invoices.update(bill.id, { status: 'paid' });
    for (const visit of await clinic.appointments.list({ where: { patientId: patient.id, status: 'booked' } })) await clinic.appointments.update(visit.id, { status: 'cancelled' });
    const { id } = await request(patient.id, 'erase');
    await desk(PrivacyDesk, 'admin').erase(id);
    const everything = JSON.stringify(await Promise.all(Object.entries(clinic).map(async ([name, table]) => [name, await (table as typeof clinic.patients).list()])));
    expect(everything).not.toContain(patient.phone);
    // Two demo patients can share a first name, so the full name is checked.
    expect(everything).not.toContain(patient.name);
    expect(await services.store.files.get(patient.clinicId, report.fileKey!)).toBeUndefined();
    expect((await desk(PatientDesk, 'receptionist').search()).some((row) => row.id === patient.id)).toBe(false);
    expect((await clinic.consents.list({ where: { patientId: patient.id } })).length).toBeGreaterThan(0);
  });

  it('does not erase a patient who still has a visit or a bill', async () => {
    const bill = (await office.clinic.invoices.list({ where: { status: 'due' } }))[0]!;
    const { id } = await request(bill.patientId, 'erase');
    expect((await office.desk(PrivacyDesk, 'admin').checkErasure(id)).isInUse).toBe(true);
    await expect(office.desk(PrivacyDesk, 'admin').erase(id)).rejects.toEqual(problem('in_use'));
  });

  it('keeps a record the law still needs, sends nothing, and erases it on the day', async () => {
    const { clinic, clock, pipeline, desk, channel } = office;
    const patientId = await idOf(3);
    const { id } = await request(patientId, 'erase');
    const admin = desk(PrivacyDesk, 'admin');
    expect((await admin.checkErasure(id)).suggestedHold).toBe('2027-12-25');
    await admin.holdUntil(id, '2026-12-28', 'Medical records are kept for three years');
    expect((await admin.requests()).find((row) => row.id === id)).toMatchObject({ status: 'on_hold', keptUntil: '2026-12-28' });
    const before = channel.sent.length;
    await office.say(3, 'clinic ka address bhejo');
    expect(channel.sent).toHaveLength(before);
    await pipeline.outreach.scheduleCleanUp('demo-clinic');
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 27, 12));
    expect((await clinic.patients.get(patientId))?.erasedAt).toBeUndefined();
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 29, 12));
    expect(await clinic.patients.get(patientId)).toMatchObject({ name: 'Erased patient' });
    expect((await admin.requests()).find((row) => row.id === id)?.status).toBe('done');
  });

  it('removes old records by itself, but not before a year', async () => {
    const { clinic, clock, pipeline, desk } = office;
    const admin = desk(PrivacyDesk, 'admin');
    await expect(admin.saveRetention(364)).rejects.toEqual(problem('retention_short'));
    await admin.saveRetention(365);
    await pipeline.outreach.scheduleCleanUp('demo-clinic');
    const { messages, patients } = clinic;
    const count = (await messages.list()).length;
    clock.advanceTo(new Date(clock.now().getTime() + 300 * DAY_MS));
    await pipeline.queue.runDue();
    expect((await messages.list()).length).toBeGreaterThanOrEqual(count);
    clock.advanceTo(new Date(clock.now().getTime() + 90 * DAY_MS));
    await pipeline.queue.runDue();
    expect((await messages.list()).every((message) => Date.parse(message.sentAt) > clock.now().getTime() - 366 * DAY_MS)).toBe(true);
    expect((await patients.list()).some((patient) => patient.erasedAt)).toBe(true);
    // Unpaid bills keep a record in use.
    for (const bill of await clinic.invoices.list({ where: { status: 'due' } })) expect((await patients.get(bill.patientId))?.erasedAt).toBeUndefined();
  });

  it('shows who did what, with patients masked', async () => {
    await office.desk(PatientDesk, 'receptionist').profile(await idOf(1));
    const log = await office.desk(PrivacyDesk, 'admin').auditLog({ staffId: 'demo-clinic-receptionist' });
    expect(log.rows[0]).toMatchObject({ who: 'Kavita Demo', action: 'view', entity: 'patients' });
    expect(JSON.stringify(log.rows)).not.toContain(demoPhone(1));
    await expect(office.desk(PrivacyDesk, 'manager').auditLog()).rejects.toThrow(AccessDenied);
  });
});

describe('logs', () => {
  it('shows agent runs with names and numbers masked', async () => {
    await office.say(3, 'mera number 9876543210 hai');
    const logs = office.desk(LogDesk, 'admin');
    const { rows } = await logs.runs();
    expect(rows[0]?.input).not.toContain('98765');
    expect((await logs.runs({ filter: 'stopped' })).rows.length).toBeGreaterThan(0);
    await expect(office.desk(LogDesk, 'manager').runs()).rejects.toThrow(AccessDenied);
  });

  it('lets an administrator try failed work again, but not twice', async () => {
    const { clinic, pipeline, desk } = office;
    const now = office.clock.now().toISOString();
    const job = await clinic.jobs.insert({ id: 'j1', clinicId: 'demo-clinic', createdAt: now, updatedAt: now, type: 'clean_up', payload: {}, runAt: now, attempts: 5, status: 'dead', lastError: 'Error: no connection' });
    const logs = desk(LogDesk, 'admin');
    expect((await logs.jobs()).dead).toMatchObject([{ id: job.id, error: 'Error: no connection' }]);
    await logs.retry(job.id);
    await expect(logs.retry(job.id)).rejects.toThrow(OfficeProblem);
    await pipeline.queue.runDue();
    expect((await clinic.jobs.get(job.id))?.status).toBe('done');
  });

  it('counts replies as free up to the monthly limit', async () => {
    const setup = office.desk(SetupDesk, 'admin');
    const logs = office.desk(LogDesk, 'admin');
    const free = await logs.costs();
    expect(free).toMatchObject({ replies: 0, ai: 0 });
    expect(free.replyMessages).toBeGreaterThan(10);
    await setup.saveRates({ template: 10, marketing: 80, reply: 10, freeReplies: 10 });
    expect((await logs.costs()).replies).toBe((free.replyMessages - 10) * 10);
  });
});

describe('inbox shortcuts', () => {
  it('approves only drafts that the Supervisor had no objection to', async () => {
    const manager = office.as('manager');
    await office.desk(SetupDesk, 'manager').saveAgent('front_desk', { ...choices, autonomy: 'draft_only' });
    await office.say(3, 'clinic ka address bhejo');
    const approvals = await manager.approvals();
    const withWarning = approvals.filter((approval) => !approval.isRoutine);
    expect(withWarning.length).toBeGreaterThan(0);
    expect(approvals.length).toBeGreaterThan(withWarning.length);
    expect(await manager.approveRoutine()).toEqual({ sent: approvals.length - withWarning.length, left: 0 });
    expect((await manager.approvals()).map((approval) => approval.id)).toEqual(withWarning.map((approval) => approval.id));
    expect(office.channel.sent.at(-1)?.text).toContain('Example Road');
  });

  it('asks a patient to come in, and the answer starts a booking', async () => {
    const nurse = office.as('nurse');
    const [question] = await nurse.clinicalInbox();
    expect((await nurse.askToVisit(question!.id)).decision).toBe('send');
    expect(office.channel.sent.at(-1)?.text).toContain('BOOK');
    expect((await nurse.clinicalInbox()).some((item) => item.id === question!.id)).toBe(false);
    await expect(office.as('receptionist').askToVisit(question!.id)).rejects.toThrow(AccessDenied);
  });
});
