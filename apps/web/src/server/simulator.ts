'use server';

import { DAY_MS, HOUR_MS, istDayAt } from '@carecrew/core';
import { DEMO_CLINIC_ID } from '@carecrew/demo';
import { getRuntime, type Runtime } from './runtime';

export interface SimulatorState {
  now: string;
  messages: { id: string; mine: boolean; text: string; at: string }[];
  runs: { id: string; agent: string; decision: string; actions: string[]; reasons: string[]; at: string }[];
  alerts: { id: string; level: 'emergency' | 'gentle'; delivered: boolean }[];
  waiting: { id: string; kind: 'approval' | 'clinical' | 'front_desk'; text?: string }[];
}

/** Simulated patients use this range only, so the simulator can never act as a stored patient. */
const PHONE = /^\+9110009\d{5}$/;
const MAX_TEXT = 1_000;

async function openDemo(phone: string): Promise<Runtime> {
  const runtime = await getRuntime();
  if (!runtime.env.DEMO_MODE) throw new Error('The simulator works only in demo mode');
  if (!PHONE.test(phone)) throw new Error('Unknown simulator phone');
  return runtime;
}

async function readState({ store, clock }: Runtime, phone: string): Promise<SimulatorState> {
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
  const undelivered = runs.some((run) => run.decision === 'guidance_not_delivered');
  return {
    now,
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

export async function approveDraft(phone: string, approvalId: string): Promise<SimulatorState> {
  const runtime = await openDemo(phone);
  const clinic = runtime.store.forClinic(DEMO_CLINIC_ID);
  const [approval, [patient]] = await Promise.all([clinic.approvals.get(approvalId), clinic.patients.list({ where: { phone }, limit: 1 })]);
  if (!patient || approval?.patientId !== patient.id) throw new Error('This draft belongs to another patient');
  await runtime.pipeline.approve(DEMO_CLINIC_ID, approvalId, `${DEMO_CLINIC_ID}-manager`);
  return readState(runtime, phone);
}
