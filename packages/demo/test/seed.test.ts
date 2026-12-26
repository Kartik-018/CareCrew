import { beforeAll, describe, expect, it } from 'vitest';
import { fixedClock, fromIst, istDateKey } from '@carecrew/core';
import { Cipher } from '@carecrew/security';
import { InMemoryStore, type ClinicStore } from '@carecrew/store';
import { DEMO_CLINIC_ID, seedDemo } from '../src/index';

// A weekday afternoon, a Sunday and a late night: the demo must look alive whenever it is started.
describe.each([fromIst(2026, 12, 25, 15), fromIst(2026, 12, 27, 11), fromIst(2027, 1, 1, 23, 50)])('demo data started at %s', (now) => {
  const store = new InMemoryStore();
  const services = { store, clock: fixedClock(now), cipher: new Cipher(Buffer.alloc(32, 7).toString('base64')), appUrl: 'http://localhost:3000' };
  let clinic: ClinicStore;
  beforeAll(async () => {
    expect(await seedDemo(services)).toBe(true);
    clinic = store.forClinic(DEMO_CLINIC_ID);
  });

  it('has two clinics and 40 patients with numbers that cannot be real', async () => {
    const ids = await store.clinicIds();
    expect(ids).toEqual(['demo-clinic', 'demo-lab']);
    const patients = (await Promise.all(ids.map((id) => store.forClinic(id).patients.list()))).flat();
    expect(patients).toHaveLength(40);
    expect(new Set(patients.map((patient) => patient.phone)).size).toBe(40);
    for (const patient of patients) expect(patient.phone).toMatch(/^\+911\d{9}$/);
  });

  it('shows work waiting for each kind of staff', async () => {
    expect((await clinic.approvals.list({ where: { status: 'pending' } })).length).toBeGreaterThanOrEqual(2);
    expect((await clinic.handoffs.list({ where: { queue: 'clinical', status: 'open' } })).length).toBeGreaterThanOrEqual(3);
    expect((await clinic.handoffs.list({ where: { queue: 'front_desk', status: 'open' } })).length).toBeGreaterThanOrEqual(1);
    for (const table of ['reports', 'invoices', 'carePlans', 'feedback'] as const) expect((await clinic[table].list()).length).toBeGreaterThan(0);
  });

  it('has booked visits and one closed emergency', async () => {
    expect((await clinic.appointments.list({ where: { status: 'booked' } })).length).toBeGreaterThanOrEqual(5);
    const alerts = await clinic.emergencyAlerts.list();
    expect(alerts).toMatchObject([{ status: 'closed', level: 'emergency' }]);
  });

  it('has a normal day on the calendar, with no doctor in two places at once', async () => {
    const visits = (await clinic.appointments.list({ orderBy: 'startsAt' })).filter((visit) => visit.status !== 'cancelled');
    const today = visits.filter((visit) => istDateKey(new Date(visit.startsAt)) === istDateKey(now));
    if (new Date(now).getUTCDay() !== 0) expect(today.length).toBeGreaterThanOrEqual(8);
    for (const list of Map.groupBy(visits, (visit) => visit.doctorId).values()) {
      for (const [index, visit] of list.entries()) expect(index === 0 || list[index - 1]!.endsAt <= visit.startsAt).toBe(true);
      const tokens = Map.groupBy(list, (visit) => istDateKey(new Date(visit.startsAt)));
      for (const day of tokens.values()) expect(new Set(day.map((visit) => visit.token)).size).toBe(day.length);
    }
    // At most one for each of the 4 doctors, and the 3 that patients booked in the sample chats.
    expect(today.filter((visit) => visit.endsAt < now.toISOString() && visit.status === 'booked').length).toBeLessThanOrEqual(7);
  });

  it('has a busy past week that the crew finished alone', async () => {
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    const runs = await clinic.agentRuns.list();
    expect(runs.every((run) => run.createdAt >= weekAgo && run.createdAt <= now.toISOString())).toBe(true);
    expect(runs.filter((run) => run.decision === 'send').length).toBeGreaterThan(80);
    expect(runs.filter((run) => run.tools.some((tool) => tool.name === 'bookAppointment' && tool.ok)).length).toBeGreaterThanOrEqual(12);
    // Nothing in it was stopped, not delivered or failed. The few chats that wait for staff are meant to.
    expect(new Set(runs.map((run) => run.decision))).toEqual(new Set(['clear', 'send', 'emergency', 'to_clinical', 'needs_approval', 'to_front_desk']));
    expect((await clinic.handoffs.list()).filter((task) => task.queue === 'front_desk')).toHaveLength(1);
    expect(await clinic.waitlist.list()).toMatchObject([{ status: 'booked' }]);
    expect((await clinic.reports.list()).filter((report) => report.status === 'viewed').length).toBe(3);
    expect((await clinic.invoices.list()).filter((bill) => bill.status === 'paid' && (bill.remindersSent ?? 0) > 0).length).toBe(3);
    const lab = store.forClinic('demo-lab');
    expect((await lab.reports.list()).filter((report) => report.status === 'viewed').length).toBe(3);
    expect(await lab.handoffs.list()).toEqual([]);
  });

  it('has a staff account for every role and does nothing the second time', async () => {
    expect(new Set((await clinic.staff.list()).map((person) => person.role)).size).toBe(6);
    expect(await seedDemo(services)).toBe(false);
  });
});
