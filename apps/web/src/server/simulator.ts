'use server';

import { DAY_MS, freeSlots, HOUR_MS, inDaytime, istDayAt, MINUTE_MS, newId } from '@carecrew/core';
import { DEMO_CLINIC_ID, sampleReport } from '@carecrew/demo';
import { VisitDesk } from '@carecrew/office';
import { getRuntime, type Runtime } from './runtime';

export interface SimulatorState {
  now: string;
  messages: { id: string; mine: boolean; text: string; at: string }[];
  runs: { id: string; agent: string; decision: string; actions: string[]; reasons: string[]; at: string }[];
  alerts: { id: string; level: 'emergency' | 'gentle'; delivered: boolean }[];
  /** The latest SMS code, shown on the simulator phone. */
  sms?: { text: string; code: string };
  waiting: { id: string; kind: 'approval' | 'clinical' | 'front_desk'; text?: string }[];
}

const STAFF_EVENTS = ['report_ready', 'visit_done', 'visit_missed', 'slot_freed', 'bill_due'] as const;
export type StaffEvent = (typeof STAFF_EVENTS)[number];
const DEMO_BIRTH_DATE = '1990-08-15';

/** Simulated patients use this range only, so the simulator can never act as a stored patient. */
const PHONE = /^\+9110009\d{5}$/;
const MAX_TEXT = 1_000;

async function openDemo(phone: string): Promise<Runtime> {
  const runtime = await getRuntime();
  if (!runtime.env.DEMO_MODE) throw new Error('The simulator works only in demo mode');
  if (!PHONE.test(phone)) throw new Error('Unknown simulator phone');
  return runtime;
}

async function readState({ store, clock, demoSms }: Runtime, phone: string): Promise<SimulatorState> {
  const clinic = store.forClinic(DEMO_CLINIC_ID);
  const now = clock.now().toISOString();
  const [patient] = await clinic.patients.list({ where: { phone }, limit: 1 });
  if (!patient) return { now, messages: [], runs: [], alerts: [], waiting: [] };
  const where = { patientId: patient.id };
  const [conversation] = await clinic.conversations.list({ where, limit: 1 });
  const [messages, runs, alerts, approvals, handoffs] = await Promise.all([
    clinic.messages.list({ where }),
    clinic.agentRuns.list({ where: { conversationId: conversation?.id ?? '' } }),
    clinic.emergencyAlerts.list({ where }),
    clinic.approvals.list({ where: { ...where, status: 'pending' } }),
    clinic.handoffs.list({ where: { ...where, status: 'open' } }),
  ]);
  const sms = demoSms.sent.findLast((item) => item.to === phone);
  const undelivered = runs.some((run) => run.decision === 'guidance_not_delivered');
  return {
    now,
    sms: sms && { text: sms.text, code: sms.code },
    messages: messages.map((message) => ({ id: message.id, mine: message.direction === 'inbound', text: message.text, at: message.sentAt })),
    runs: runs.map((run) => ({ id: run.id, agent: run.agent, decision: run.decision.split(':')[0] ?? run.decision, actions: run.trigger === 'message' ? run.tools.filter((tool) => tool.ok).map((tool) => tool.name) : [run.trigger], reasons: run.violations.map((violation) => violation.reason), at: run.createdAt })),
    alerts: alerts.filter((alert) => alert.status !== 'closed').map((alert) => ({ id: alert.id, level: alert.level, delivered: !undelivered })),
    waiting: [
      ...approvals.map((approval) => ({ id: approval.id, kind: 'approval' as const, text: approval.draft })),
      ...handoffs.map((handoff) => ({ id: handoff.id, kind: handoff.queue, text: handoff.blockedReason })),
    ],
  };
}

export async function loadSimulator(phone: string): Promise<SimulatorState> {
  return readState(await openDemo(phone), phone);
}

export async function sendAsPatient(phone: string, text: string): Promise<SimulatorState> {
  const runtime = await openDemo(phone);
  const trimmed = text.trim().slice(0, MAX_TEXT);
  if (trimmed) {
    // Messages written in the same millisecond would have no clear order.
    runtime.clock.advanceBy(1);
    await runtime.pipeline.receive({ clinicId: DEMO_CLINIC_ID, from: phone, text: trimmed, externalId: `sim.${crypto.randomUUID()}`, profileName: 'Simulator Patient' });
  }
  return readState(runtime, phone);
}

export async function skipTime(phone: string, to: 'hour' | 'morning' | 'three_days'): Promise<SimulatorState> {
  const runtime = await openDemo(phone);
  const now = runtime.clock.now();
  const target = to === 'hour' ? new Date(now.getTime() + HOUR_MS) : to === 'morning' ? istDayAt(now, 1, 9) : new Date(now.getTime() + 3 * DAY_MS);
  await runtime.pipeline.queue.fastForward(runtime.clock, target);
  return readState(runtime, phone);
}

/** Plays what the clinic does in a script, through the same code the staff screens use. */
export async function clinicEvent(phone: string, event: StaffEvent): Promise<SimulatorState> {
  const runtime = await openDemo(phone);
  if (!STAFF_EVENTS.includes(event)) throw new Error('Unknown event');
  const { store, clock, pipeline } = runtime;
  const clinic = store.forClinic(DEMO_CLINIC_ID);
  const [[patient], [details]] = await Promise.all([clinic.patients.list({ where: { phone }, limit: 1 }), clinic.clinics.list({ limit: 1 })]);
  if (!patient || !details) throw new Error('Send a message first');
  const record = () => ({ id: newId(), clinicId: DEMO_CLINIC_ID, createdAt: clock.now().toISOString(), updatedAt: clock.now().toISOString() });
  if (event === 'report_ready') {
    if (!patient.dateOfBirth) await clinic.patients.update(patient.id, { dateOfBirth: DEMO_BIRTH_DATE });
    const fileKey = await store.files.put(DEMO_CLINIC_ID, sampleReport(details.name));
    const report = await clinic.reports.insert({ ...record(), patientId: patient.id, title: 'Sample test', status: 'ready', fileKey });
    await pipeline.outreach.reportReady(DEMO_CLINIC_ID, report.id);
  } else if (event === 'bill_due') {
    const bill = await clinic.invoices.insert({ ...record(), patientId: patient.id, description: 'Consultation', amountPaise: 70_000, status: 'due', dueAt: clock.now().toISOString(), claimStatus: 'none' });
    await pipeline.outreach.remindAboutPayment(DEMO_CLINIC_ID, bill.id);
  } else if (event === 'slot_freed') {
    const [waiting] = await clinic.waitlist.list({ where: { patientId: patient.id, status: 'waiting' }, limit: 1 });
    const doctor = waiting && (await clinic.doctors.get(waiting.doctorId));
    if (!waiting || !doctor) throw new Error('This patient is not on the waitlist');
    // Offers go out in the daytime only, so the clock moves to the morning if it is night.
    await pipeline.queue.fastForward(clock, inDaytime(clock.now()));
    const booked = await clinic.appointments.list({ where: { doctorId: doctor.id, status: 'booked' } });
    const slot = freeSlots(doctor, booked, new Date(clock.now().getTime() + HOUR_MS), new Date(waiting.until), clock.now())[0];
    if (!slot) throw new Error('No time is free');
    await pipeline.outreach.visitCancelled({ ...record(), patientId: 'another-patient', doctorId: doctor.id, startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(), token: 1, status: 'cancelled', visitType: 'new' });
    await pipeline.queue.runDue();
  } else {
    const [visit] = await clinic.appointments.list({ where: { patientId: patient.id, status: 'booked' }, orderBy: 'startsAt', limit: 1 });
    if (!visit) throw new Error('This patient has no visit');
    await pipeline.queue.fastForward(clock, new Date(Math.max(Date.parse(visit.endsAt) + 10 * MINUTE_MS, clock.now().getTime())));
    const desk = new VisitDesk({ store, clock, pipeline, staff: { staffId: `${DEMO_CLINIC_ID}-receptionist`, clinicId: DEMO_CLINIC_ID, role: 'receptionist' } });
    if (event === 'visit_missed') await desk.missed(visit.id);
    else {
      await desk.complete(visit.id);
      await pipeline.queue.fastForward(clock, inDaytime(new Date(clock.now().getTime() + 3 * HOUR_MS)));
    }
  }
  return readState(runtime, phone);
}

export async function approveDraft(phone: string, approvalId: string): Promise<SimulatorState> {
  const runtime = await openDemo(phone);
  const clinic = runtime.store.forClinic(DEMO_CLINIC_ID);
  const [approval, [patient]] = await Promise.all([clinic.approvals.get(approvalId), clinic.patients.list({ where: { phone }, limit: 1 })]);
  if (!patient || approval?.patientId !== patient.id) throw new Error('This draft belongs to another patient');
  await runtime.pipeline.approve(DEMO_CLINIC_ID, approvalId, `${DEMO_CLINIC_ID}-manager`);
  return readState(runtime, phone);
}
