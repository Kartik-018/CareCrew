import { Pipeline, templateBody, TEMPLATES, type Outreach, type Services, type TemplateName } from '@carecrew/agents';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { AdjustableClock, AGENT_IDS, DAY_MS, freeSlots, HOUR_MS, istDayAt, newId, type AgentId, type Appointment, type Doctor } from '@carecrew/core';
import { MockLlmProvider } from '@carecrew/llm';
import { MockSmsSender } from '@carecrew/notify';
import type { ClinicStore } from '@carecrew/store';
import { demoClinics, demoName, demoPhone, type DemoClinic } from './clinics';
import { sampleReport } from './sample-report';

export const DEMO_CLINIC_ID = 'demo-clinic';

/** Past conversations, played through the real pipeline so logs, inboxes and approvals are genuine. */
const CONVERSATIONS: readonly { patient: number; hoursAgo: number; messages: readonly string[] }[] = [
  { patient: 0, hoursAgo: 70, messages: ['seene me dard ho raha hai'] },
  { patient: 1, hoursAgo: 30, messages: ['Kal shaam skin doctor ka appointment chahiye', '1'] },
  { patient: 2, hoursAgo: 26, messages: ['Hello', 'What is the fee for the dermatologist?'] },
  { patient: 3, hoursAgo: 20, messages: ['मुझे बच्चों के डॉक्टर से मिलना है', '2'] },
  { patient: 4, hoursAgo: 9, messages: ['do din se bukhar hai, kya karun'] },
  { patient: 5, hoursAgo: 7, messages: ['discount milega kya'] },
  { patient: 6, hoursAgo: 6, messages: ['skin par daane ho gaye hain'] },
  { patient: 7, hoursAgo: 5, messages: ['clinic ka address bhejo', 'Thank you'] },
  { patient: 8, hoursAgo: 4, messages: ['kya mujhe discount mil sakta hai'] },
  { patient: 9, hoursAgo: 3, messages: ['Can someone help me with the wheelchair ramp?'] },
  { patient: 10, hoursAgo: 2, messages: ['heart doctor ka appointment chahiye', '1'] },
  { patient: 11, hoursAgo: 1, messages: ['kya main yeh cream laga sakti hoon'] },
];
const PATIENTS_PER_CLINIC = [30, 10];
const VISITS_TODAY = 4;
/** Reports and Billing send private links on their own here, because the identity check already protects them. */
const FULL_AUTO: readonly AgentId[] = ['safety', 'supervisor', 'reports', 'billing'];

async function setUpClinic(store: ClinicStore, demo: DemoClinic, createdAt: string): Promise<void> {
  const clinicId = demo.clinic.id;
  const stamp = { clinicId, createdAt, updatedAt: createdAt };
  await store.clinics.insert({ ...demo.clinic, ...stamp });
  for (const doctor of demo.doctors) await store.doctors.insert({ ...doctor, ...stamp });
  for (const { name, role, doctorId } of demo.staff) {
    await store.staff.insert({ ...stamp, id: `${clinicId}-${role}`, name, role, doctorId, email: `${role}@${clinicId}.example`, onDuty: role !== 'admin', active: true });
  }
  for (const entry of demo.knowledge) await store.knowledge.insert({ ...entry, ...stamp, id: newId() });
  for (const agent of AGENT_IDS) {
    await store.agentSettings.insert({ ...stamp, id: `${clinicId}-${agent}`, agent, enabled: true, autonomy: FULL_AUTO.includes(agent) ? 'full_auto' : 'auto_safe', tone: 'warm' });
  }
  for (const name of Object.keys(TEMPLATES) as TemplateName[]) {
    for (const language of ['en', 'hi', 'hinglish'] as const) {
      await store.templates.insert({ ...stamp, id: newId(), name, language, category: 'utility', body: templateBody(name, language), approval: 'approved' });
    }
  }
}

interface Setup {
  store: ClinicStore;
  clinicId: string;
  clinicName: string;
  doctors: readonly Doctor[];
  now: Date;
  files: Services['store']['files'];
  outreach: Outreach;
}

/** Every visit of a doctor, counted as taking up its time even if it is already over. */
async function occupied(store: ClinicStore, doctorId: string): Promise<Appointment[]> {
  return (await store.appointments.list({ where: { doctorId } })).map((visit) => ({ ...visit, status: 'booked' }));
}

/**
 * A normal working day: a few visits for each doctor, spread over their hours.
 * Visits that have passed are finished, except the latest one, which staff still need to mark.
 */
async function fillToday({ store, clinicId, doctors, now, outreach }: Setup, patientIds: readonly string[]): Promise<void> {
  const today = istDayAt(now, 0);
  let next = 0;
  for (const doctor of doctors) {
    const slots = freeSlots(doctor, await occupied(store, doctor.id), today, istDayAt(now, 1), new Date(today.getTime() - 1));
    const chosen = Array.from({ length: Math.min(VISITS_TODAY, slots.length) }, (_, index) => slots[Math.floor(((index + 0.5) * slots.length) / VISITS_TODAY)]);
    const past = chosen.filter((slot) => slot && slot.endsAt < now).length;
    for (const [index, slot] of chosen.entries()) {
      const patientId = patientIds[next++ % patientIds.length];
      if (!slot || !patientId) continue;
      await store.appointments.insert({
        id: newId(),
        clinicId,
        createdAt: today.toISOString(),
        updatedAt: now.toISOString(),
        patientId,
        doctorId: doctor.id,
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        token: await outreach.nextToken(store, doctor.id, slot.startsAt),
        status: index < past - 1 ? 'completed' : 'booked',
        visitType: 'follow_up',
      });
    }
  }
}

/** Adds past and upcoming visits, reports, dues and follow-ups for patients who have no conversation. */
async function addHistory(setup: Setup, from: number, count: number): Promise<void> {
  const { store, clinicId, clinicName, doctors, now, files, outreach } = setup;
  const seenBefore: string[] = [];
  const stamp = { clinicId, createdAt: now.toISOString(), updatedAt: now.toISOString() };
  for (let offset = 0; offset < count; offset++) {
    const index = from + offset;
    const doctor = doctors[offset % doctors.length];
    if (!doctor) return;
    const patientId = newId();
    const language = (['en', 'hinglish', 'hi'] as const)[offset % 3] ?? 'en';
    await store.patients.insert({ ...stamp, id: patientId, name: demoName(index), phone: demoPhone(index + 1), language, dateOfBirth: `${1950 + ((offset * 7) % 50)}-0${1 + (offset % 9)}-1${offset % 10}` });
    await store.consents.insert({ ...stamp, id: newId(), patientId, purpose: 'care', granted: true, channel: 'front_desk', text: 'Agreed at the front desk to care messages.', recordedAt: stamp.createdAt });

    const isPast = offset % 3 !== 0;
    const start = istDayAt(now, isPast ? -7 + (offset % 6) : offset % 5);
    const slots = freeSlots(doctor, await occupied(store, doctor.id), start, new Date(start.getTime() + 3 * DAY_MS), isPast ? new Date(start.getTime() - 1) : now).filter((slot) => !isPast || slot.endsAt < now);
    const slot = slots[(offset * 3) % Math.max(1, slots.length)];
    if (!slot) continue;
    const appointmentId = newId();
    await store.appointments.insert({
      ...stamp,
      id: appointmentId,
      patientId,
      doctorId: doctor.id,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      token: await outreach.nextToken(store, doctor.id, slot.startsAt),
      status: isPast ? (offset % 7 === 1 ? 'no_show' : 'completed') : 'booked',
      visitType: offset % 2 === 0 ? 'new' : 'follow_up',
    });
    if (!isPast) continue;
    seenBefore.push(patientId);
    if (offset % 4 === 1) {
      const isReady = offset % 8 === 1;
      const fileKey = isReady ? await files.put(clinicId, sampleReport(clinicName)) : undefined;
      await store.reports.insert({ ...stamp, id: newId(), patientId, title: 'Sample test', status: isReady ? 'ready' : 'processing', fileKey });
    }
    if (offset % 5 === 2) {
      const claimStatus = offset % 2 === 0 ? 'submitted' : 'none';
      const bill = await store.invoices.insert({ ...stamp, id: newId(), patientId, description: 'Consultation', amountPaise: doctor.feePaise, status: 'due', dueAt: new Date(now.getTime() - DAY_MS / 2).toISOString(), claimStatus });
      await outreach.schedulePaymentReminder(bill);
    }
    if (offset % 4 === 2) {
      const plan = await store.carePlans.insert({ ...stamp, id: newId(), patientId, doctorId: doctor.id, kind: offset % 8 === 2 ? 'follow_up' : 'vaccination', text: 'Please come for the visit we planned.', dueAt: istDayAt(now, 4 + (offset % 10), 10).toISOString(), status: 'scheduled' });
      await outreach.scheduleCarePlan(plan);
    }
    if (offset % 3 === 1) {
      const rating = 2 + (offset % 4);
      const isPoor = rating <= 3;
      await store.feedback.insert({
        ...stamp,
        id: newId(),
        patientId,
        appointmentId,
        rating,
        comment: isPoor ? 'The waiting time was longer than we were told.' : undefined,
        escalatedAt: isPoor ? stamp.createdAt : undefined,
        reviewRequestedAt: isPoor ? undefined : stamp.createdAt,
      });
    }
  }
  await fillToday(setup, seenBefore);
}

/** Known to everyone, so it only protects invented data. Shown on the sign-in page in demo mode. */
export const DEMO_PASSWORD = 'neem-tree-demo';
export const DEMO_CLINIC_IDS: readonly string[] = demoClinics.map((demo) => demo.clinic.id);

/** Fills an empty store with two invented clinics. Does nothing if any clinic already exists. */
export async function seedDemo({ store, clock, cipher, appUrl }: Pick<Services, 'store' | 'clock' | 'cipher' | 'appUrl'>): Promise<boolean> {
  if ((await store.clinicIds()).length > 0) return false;
  const now = clock.now();
  const setUpAt = new Date(now.getTime() - 60 * DAY_MS).toISOString();
  for (const demo of demoClinics) await setUpClinic(store.forClinic(demo.clinic.id), demo, setUpAt);

  const past = new AdjustableClock({ now: () => new Date(now.getTime() - 4 * DAY_MS) });
  const failures: unknown[] = [];
  const mocks = { store, cipher, appUrl, channel: new SimulatedWhatsAppChannel(), sms: new MockSmsSender(), llm: new MockLlmProvider(), onError: (error: unknown) => failures.push(error) };
  const pipeline = new Pipeline({ ...mocks, clock: past });
  for (const { patient, hoursAgo, messages } of CONVERSATIONS) {
    await pipeline.queue.fastForward(past, new Date(now.getTime() - hoursAgo * HOUR_MS));
    for (const [step, text] of messages.entries()) {
      await pipeline.receive({ clinicId: DEMO_CLINIC_ID, from: demoPhone(patient + 1), text, externalId: `seed.${patient}.${step}`, profileName: demoName(patient) });
      past.advanceBy(40_000);
    }
  }
  if (failures.length > 0) throw new Error('The demo data could not be created', { cause: failures[0] });

  const clinic = store.forClinic(DEMO_CLINIC_ID);
  for (const alert of await clinic.emergencyAlerts.list({ where: { status: 'active' } })) {
    const closedAt = new Date(Date.parse(alert.createdAt) + 15 * 60_000).toISOString();
    const staffId = `${DEMO_CLINIC_ID}-nurse`;
    await clinic.emergencyAlerts.update(alert.id, { status: 'closed', acknowledgedBy: staffId, acknowledgedAt: closedAt, closedBy: staffId, closingNote: 'Called the family. They had already reached the hospital.', updatedAt: closedAt });
    await clinic.conversations.update(alert.conversationId, { status: 'open', agentsPausedAt: undefined, updatedAt: closedAt });
  }

  const { outreach } = new Pipeline({ ...mocks, clock });
  let index = CONVERSATIONS.length;
  for (const [position, demo] of demoClinics.entries()) {
    const total = PATIENTS_PER_CLINIC[position] ?? 0;
    const count = position === 0 ? total - CONVERSATIONS.length : total;
    const scoped = store.forClinic(demo.clinic.id);
    await addHistory({ store: scoped, clinicId: demo.clinic.id, clinicName: demo.clinic.name, doctors: await scoped.doctors.list(), now, files: store.files, outreach }, index, count);
    index += count;
  }
  return true;
}
