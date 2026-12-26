import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS, MINUTE_MS, newId, type AgentRun, type Feedback, type Patient } from '@carecrew/core';
import { DEMO_CLINIC_ID } from '@carecrew/demo';
import { BillDesk, FeedbackDesk, LATEST, LogDesk, PrivacyDesk, SetupDesk, StaffAssistant } from '../src/index';
import { openOffice } from './open-office';

let office: Awaited<ReturnType<typeof openOffice>>;
beforeEach(async () => {
  office = await openOffice();
});
const at = (ago: number) => new Date(office.clock.now().getTime() - ago).toISOString();
const record = (ago: number) => ({ id: newId(), clinicId: DEMO_CLINIC_ID, createdAt: at(ago), updatedAt: at(ago) });
const run = (ago: number, extra: Partial<AgentRun> = {}): AgentRun => ({ ...record(ago), agent: 'billing', trigger: 'message', input: 'x', tools: [], violations: [], decision: 'send', costPaise: 0, ...extra });

/** Reads every page, as someone who keeps pressing "Show older". */
async function everyPage<T extends { id: string }>(read: (before?: string) => Promise<{ rows: T[]; next?: string }>): Promise<{ rows: T[]; sizes: number[] }> {
  const [rows, sizes]: [T[], number[]] = [[], []];
  for (let before: string | undefined, isLast = false; !isLast; ) {
    const page = await read(before);
    rows.push(...page.rows);
    sizes.push(page.rows.length);
    before = page.next;
    isLast = before === undefined;
  }
  return { rows, sizes };
}

describe('a clinic with a long history', () => {
  it('pages through the agent log without losing or repeating a line', async () => {
    const { agentRuns } = office.clinic;
    // Several agents often work on a message in the same moment.
    for (let moment = 0; moment < 260; moment++) for (let step = 0; step < 3; step++) await agentRuns.insert(run(40 * DAY_MS + moment * MINUTE_MS, { decision: moment % 50 === 0 ? 'block' : 'send' }));
    const desk = office.desk(LogDesk, 'admin');
    const all = await everyPage((before) => desk.runs({ before }));
    const stored = await agentRuns.list({ descending: true });
    expect(all.rows.map((row) => row.at)).toEqual(stored.map((row) => row.createdAt));
    expect(new Set(all.rows.map((row) => row.id)).size).toBe(stored.length);
    expect(Math.max(...all.sizes)).toBeLessThanOrEqual(100);
    const stopped = await everyPage((before) => desk.runs({ before, filter: 'stopped', agent: 'billing' }));
    expect(stopped.rows.filter((row) => row.at < at(30 * DAY_MS))).toHaveLength(18);
  });

  it('finds one person in a long record of who opened what', async () => {
    const { auditLog } = office.clinic;
    for (let index = 0; index < 1_100; index++) {
      await auditLog.insert({ ...record(50 * DAY_MS + index * MINUTE_MS), actor: { kind: 'staff', staffId: index % 100 === 0 ? 'someone-rare' : 'someone-busy' }, action: 'view', entity: 'patients' });
    }
    const { rows, sizes } = await everyPage((before) => office.desk(PrivacyDesk, 'admin').auditLog({ staffId: 'someone-rare', before }));
    expect([rows.length, sizes]).toEqual([11, [11]]);
  });

  it('shows the newest chats, and to a doctor only the newest of their own', async () => {
    const all = await office.as('receptionist').conversations();
    expect(await office.as('receptionist').conversations('all', 5)).toEqual(all.slice(0, 5));
    const doctor = office.as('doctor', 'demo-dr-rao');
    const own = await doctor.conversations();
    expect(own.length).toBeLessThan(all.length);
    expect(await doctor.conversations('all', 3)).toEqual(own.slice(0, 3));
  });

  it('keeps old work that still needs a person above the limit', async () => {
    const { clinic, desk } = office;
    const [patient] = (await clinic.patients.list({ limit: 1 })) as [Patient];
    const bill = (ago: number, extra: object) => ({ ...record(ago), patientId: patient.id, description: 'Visit', amountPaise: 100, status: 'paid' as const, claimStatus: 'none' as const, dueAt: at(ago), ...extra });
    const oldDue = await clinic.invoices.insert(bill(300 * DAY_MS, { status: 'due' }));
    const oldClaim = await clinic.invoices.insert(bill(300 * DAY_MS, { claimStatus: 'submitted' }));
    const rating = (ago: number, extra: Partial<Feedback>): Feedback => ({ ...record(ago), patientId: patient.id, appointmentId: 'old-visit', rating: 5, ...extra });
    const oldComplaint = await clinic.feedback.insert(rating(300 * DAY_MS, { rating: 1, escalatedAt: at(300 * DAY_MS) }));
    for (let index = 0; index < LATEST + 20; index++) {
      await clinic.invoices.insert(bill(index * MINUTE_MS, {}));
      await clinic.feedback.insert(rating(index * MINUTE_MS, {}));
    }
    const bills = await desk(BillDesk, 'billing').list();
    expect(bills.filter((row) => row.status !== 'due')).toHaveLength(LATEST + 1);
    expect(bills.map((row) => row.id)).toEqual(expect.arrayContaining([oldDue.id, oldClaim.id]));
    const opinions = await desk(FeedbackDesk, 'manager').list();
    expect(opinions.slice(0, LATEST).map((row) => row.id)).not.toContain(oldComplaint.id);
    expect(opinions.find((row) => row.id === oldComplaint.id)?.state).toBe('open');
    const { tasks } = await desk(StaffAssistant, 'manager').brief();
    expect(tasks.find((task) => task.name === 'unhappy')?.count).toBe(opinions.filter((row) => row.state === 'open').length);
  });

  it('counts only the last days for the figures and the agents', async () => {
    const { clinic, as, desk } = office;
    const before = [await as('manager').metrics(), await desk(SetupDesk, 'manager').agents()] as const;
    await clinic.agentRuns.insert(run(8 * DAY_MS, { decision: 'block' }));
    await clinic.agentRuns.insert(run(20 * DAY_MS, { tools: [{ name: 'bookAppointment', ok: true }] }));
    expect([await as('manager').metrics(), (await desk(SetupDesk, 'manager').agents()).map((card) => [card.runs, card.stopped])]).toEqual([before[0], before[1].map((card) => [card.runs, card.stopped])]);
    await clinic.agentRuns.insert(run(6 * DAY_MS, { decision: 'block' }));
    expect((await as('manager').metrics()).stoppedBySupervisor).toBe(before[0].stoppedBySupervisor + 1);
  });
});
