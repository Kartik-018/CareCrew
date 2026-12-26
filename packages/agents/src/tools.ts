import { randomInt } from 'node:crypto';
import { ageOn, DAY_MS, freeSlots, HOUR_MS, istDayAt, MINUTE_MS, newId, type AgentId, type Appointment, type ClinicRecordStamp, type Doctor, type JobQueue } from '@carecrew/core';
import { ConflictError, type ClinicStore } from '@carecrew/store';
import { z } from 'zod';
import { createLink } from './links';
import type { Services } from './services';

export interface ToolContext {
  clinicId: string;
  patientId: string;
  conversationId: string;
  store: ClinicStore;
  services: Pick<Services, 'clock' | 'cipher' | 'sms' | 'appUrl'>;
  queue: JobQueue;
}

interface Tool<Input extends z.ZodType, Output extends z.ZodType> {
  input: Input;
  output: Output;
  run(input: z.output<Input>, context: ToolContext): Promise<z.input<Output>>;
}
const tool = <Input extends z.ZodType, Output extends z.ZodType>(definition: Tool<Input, Output>) => definition;

const iso = z.iso.datetime();
const none = z.object({});
const booking = z.object({ appointmentId: z.string(), startsAt: iso, token: z.number() });

const CODE_VALID_MS = 10 * MINUTE_MS;
const IDENTITY_VALID_MS = 30 * MINUTE_MS;
const IDENTITY_LOCK_MS = DAY_MS;
const MAX_IDENTITY_FAILURES = 3;
export const REPORT_LINK_MS = DAY_MS;
const PAYMENT_LINK_MS = 7 * DAY_MS;
export const FORM_LINK_MS = 7 * DAY_MS;
const RECENT_VISIT_MS = 90 * DAY_MS;

const nowOf = ({ services }: ToolContext) => services.clock.now().toISOString();
const stampOf = (context: ToolContext): ClinicRecordStamp => ({ id: newId(), clinicId: context.clinicId, createdAt: nowOf(context), updatedAt: nowOf(context) });
const codeHash = (code: string, { services, conversationId }: ToolContext) => services.cipher.fingerprint(code, `code:${conversationId}`);

async function doctorById(store: ClinicStore, doctorId: string): Promise<Doctor> {
  const doctor = await store.doctors.get(doctorId);
  if (!doctor?.active) throw new Error('This doctor is not available');
  return doctor;
}

const reminderKeys = (appointmentId: string) => [`reminder_day:${appointmentId}`, `reminder_soon:${appointmentId}`] as const;

/** Reminders at 6 pm the day before and 2 hours before. Any that are already past are skipped. */
export async function scheduleReminders(queue: JobQueue, appointment: Appointment, now: Date): Promise<void> {
  const start = new Date(appointment.startsAt);
  const [dayKey, soonKey] = reminderKeys(appointment.id);
  for (const { key, runAt } of [
    { key: dayKey, runAt: istDayAt(start, -1, 18) },
    { key: soonKey, runAt: new Date(start.getTime() - 2 * HOUR_MS) },
  ]) {
    if (runAt > now) await queue.add({ clinicId: appointment.clinicId, type: 'appointment_reminder', payload: { appointmentId: appointment.id }, runAt, key });
    else await queue.cancel(appointment.clinicId, key);
  }
}

export async function cancelReminders(queue: JobQueue, appointment: Appointment): Promise<void> {
  for (const key of reminderKeys(appointment.id)) await queue.cancel(appointment.clinicId, key);
}

/** Tells the waitlist that a time is free again. */
export async function announceFreeSlot(queue: JobQueue, { clinicId, doctorId, startsAt }: Pick<Appointment, 'clinicId' | 'doctorId' | 'startsAt'>, now: Date): Promise<void> {
  await queue.add({ clinicId, type: 'waitlist_fill', payload: { doctorId, slot: startsAt }, runAt: now, key: `waitlist_fill:${doctorId}:${startsAt}` });
}

/** The next token for a doctor on one day. Cancelled visits keep their number, so no two patients ever share one. */
export async function nextToken(store: ClinicStore, doctorId: string, start: Date): Promise<number> {
  const visits = await store.appointments.list({ where: { doctorId }, from: { startsAt: istDayAt(start, 0).toISOString() }, until: { startsAt: istDayAt(start, 1).toISOString() } });
  return Math.max(0, ...visits.map((visit) => visit.token)) + 1;
}

/** The booked visits that can overlap with a time in this range. No visit is as long as a day. */
export function bookedAround(store: ClinicStore, doctorId: string, from: Date, until: Date = from): Promise<Appointment[]> {
  const [first, last] = [new Date(from.getTime() - DAY_MS), new Date(until.getTime() + DAY_MS)];
  return store.appointments.list({ where: { doctorId, status: 'booked' }, from: { startsAt: first.toISOString() }, until: { startsAt: last.toISOString() } });
}

async function ownAppointment(appointmentId: string, { store, patientId }: ToolContext): Promise<Appointment> {
  const appointment = await store.appointments.get(appointmentId);
  if (appointment?.patientId !== patientId) throw new Error('This appointment belongs to another patient');
  return appointment;
}

async function requireIdentity({ store, conversationId, services }: ToolContext): Promise<void> {
  const conversation = await store.conversations.get(conversationId);
  if ((conversation?.identityVerifiedUntil ?? '') <= services.clock.now().toISOString()) throw new Error('The patient has not confirmed who they are');
}

async function sendCode(context: ToolContext): Promise<{ codeHash: string; expiresAt: string }> {
  const { store, services, patientId } = context;
  const [patient, [clinic]] = await Promise.all([store.patients.get(patientId), store.clinics.list({ limit: 1 })]);
  if (!patient || !clinic) throw new Error('This patient does not exist');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const to = patient.guardian?.phone ?? patient.phone;
  if (to === undefined) throw new Error('This patient has not shared a phone number');
  await services.sms.send({ kind: 'code', to, code, text: `${code} is your ${clinic.name} code. It works for 10 minutes. Do not share it with anyone.` });
  return { codeHash: codeHash(code, context), expiresAt: new Date(services.clock.now().getTime() + CODE_VALID_MS).toISOString() };
}

/** Counts a wrong answer across all attempts, so asking for a new code never gives extra guesses. */
async function recordFailure(context: ToolContext): Promise<{ ok: false; locked: boolean }> {
  const { store, conversationId, services } = context;
  const failures = ((await store.conversations.get(conversationId))?.identityFailures ?? 0) + 1;
  const locked = failures >= MAX_IDENTITY_FAILURES;
  await store.conversations.update(conversationId, {
    identityFailures: locked ? 0 : failures,
    identityLockedUntil: locked ? new Date(services.clock.now().getTime() + IDENTITY_LOCK_MS).toISOString() : undefined,
    updatedAt: nowOf(context),
  });
  return { ok: false, locked };
}

export const tools = {
  findSlots: tool({
    input: z.object({ doctorId: z.string(), from: iso, until: iso, limit: z.number().int().min(1).max(10) }),
    output: z.array(iso),
    async run({ doctorId, from, until, limit }, { store, services }) {
      const doctor = await doctorById(store, doctorId);
      const booked = await bookedAround(store, doctorId, new Date(from), new Date(until));
      return freeSlots(doctor, booked, new Date(from), new Date(until), services.clock.now())
        .slice(0, limit)
        .map((slot) => slot.startsAt.toISOString());
    },
  }),

  /** Books a time, or reports `taken` if someone else booked it first. */
  bookAppointment: tool({
    input: z.object({ doctorId: z.string(), startsAt: iso }),
    output: z.union([booking, z.object({ taken: z.literal(true) })]),
    async run({ doctorId, startsAt }, context) {
      const { patientId, store, services, queue } = context;
      const doctor = await doctorById(store, doctorId);
      const start = new Date(startsAt);
      const booked = await bookedAround(store, doctorId, start);
      const [free] = freeSlots(doctor, booked, start, new Date(start.getTime() + 1), services.clock.now());
      if (!free) return { taken: true as const };
      const earlier = await store.appointments.list({ where: { patientId, status: 'completed' }, limit: 1 });
      const appointment: Appointment = {
        ...stampOf(context),
        patientId,
        doctorId,
        startsAt,
        endsAt: free.endsAt.toISOString(),
        token: await nextToken(store, doctorId, start),
        status: 'booked',
        visitType: earlier.length > 0 ? 'follow_up' : 'new',
      };
      try {
        await store.appointments.insert(appointment);
      } catch (error) {
        if (error instanceof ConflictError) return { taken: true as const };
        throw error;
      }
      await scheduleReminders(queue, appointment, services.clock.now());
      return { appointmentId: appointment.id, startsAt, token: appointment.token };
    },
  }),

  nextAppointment: tool({
    input: none,
    output: z.object({ appointmentId: z.string(), doctorId: z.string(), startsAt: iso, token: z.number() }).optional(),
    async run(_input, context) {
      const visits = await context.store.appointments.list({ where: { patientId: context.patientId, status: 'booked' }, orderBy: 'startsAt' });
      const next = visits.find((visit) => visit.startsAt > nowOf(context));
      return next && { appointmentId: next.id, doctorId: next.doctorId, startsAt: next.startsAt, token: next.token };
    },
  }),

  /** The doctor this patient saw or missed recently, so "BOOK" after a reminder needs no further question. */
  lastDoctor: tool({
    input: none,
    output: z.string().optional(),
    async run(_input, { store, patientId, services }) {
      const since = new Date(services.clock.now().getTime() - RECENT_VISIT_MS).toISOString();
      const visits = await store.appointments.list({ where: { patientId }, orderBy: 'startsAt', descending: true });
      return visits.find((visit) => visit.startsAt >= since && (visit.status === 'no_show' || visit.status === 'completed'))?.doctorId;
    },
  }),

  cancelAppointment: tool({
    input: z.object({ appointmentId: z.string() }),
    output: z.object({ doctorId: z.string(), startsAt: iso }),
    async run({ appointmentId }, context) {
      const appointment = await ownAppointment(appointmentId, context);
      if (appointment.status !== 'booked') throw new Error('Only a booked visit can be cancelled');
      await context.store.appointments.update(appointmentId, { status: 'cancelled', updatedAt: nowOf(context) });
      await cancelReminders(context.queue, appointment);
      await announceFreeSlot(context.queue, appointment, context.services.clock.now());
      return { doctorId: appointment.doctorId, startsAt: appointment.startsAt };
    },
  }),

  joinWaitlist: tool({
    input: z.object({ doctorId: z.string(), from: iso, until: iso }),
    output: z.object({ waitlistId: z.string() }),
    async run({ doctorId, from, until }, context) {
      await doctorById(context.store, doctorId);
      const existing = await context.store.waitlist.list({ where: { patientId: context.patientId, doctorId, status: 'waiting' }, limit: 1 });
      if (existing[0]) return { waitlistId: (await context.store.waitlist.update(existing[0].id, { from, until, updatedAt: nowOf(context) })).id };
      const entry = await context.store.waitlist.insert({ ...stampOf(context), patientId: context.patientId, doctorId, from, until, status: 'waiting' });
      return { waitlistId: entry.id };
    },
  }),

  /** Closes a waitlist offer. A declined time goes to the next person. */
  settleOffer: tool({
    input: z.object({ waitlistId: z.string(), accepted: z.boolean() }),
    output: none,
    async run({ waitlistId, accepted }, context) {
      const entry = await context.store.waitlist.get(waitlistId);
      if (entry?.patientId !== context.patientId) throw new Error('This offer belongs to another patient');
      await context.store.waitlist.update(waitlistId, { status: accepted ? 'booked' : 'expired', updatedAt: nowOf(context) });
      await context.queue.cancel(context.clinicId, `waitlist_expire:${waitlistId}`);
      if (!accepted && entry.offeredSlotAt) await announceFreeSlot(context.queue, { clinicId: entry.clinicId, doctorId: entry.doctorId, startsAt: entry.offeredSlotAt }, context.services.clock.now());
      return {};
    },
  }),

  /** Clinic facts for the front desk. Nothing here is about a patient. */
  lookupClinic: tool({
    input: none,
    output: z.object({
      name: z.string(),
      address: z.string(),
      phone: z.string(),
      hours: z.array(z.object({ weekday: z.number(), open: z.string(), close: z.string() })),
      reviewLink: z.string().optional(),
    }),
    async run(_input, { store }) {
      const [clinic] = await store.clinics.list({ limit: 1 });
      if (!clinic) throw new Error('This clinic is not set up');
      return clinic;
    },
  }),

  lookupKnowledge: tool({
    input: z.object({ kinds: z.array(z.enum(['service', 'package', 'insurance', 'preparation', 'faq', 'policy'])) }),
    output: z.array(z.object({ id: z.string(), kind: z.string(), title: z.string(), body: z.string(), pricePaise: z.number().optional() })),
    async run({ kinds }, { store }) {
      return (await store.knowledge.list({ orderBy: 'title' })).filter((entry) => kinds.includes(entry.kind));
    },
  }),

  findReports: tool({
    input: none,
    output: z.array(z.object({ reportId: z.string(), ready: z.boolean() })),
    async run(_input, { store, patientId }) {
      const reports = await store.reports.list({ where: { patientId }, descending: true });
      return reports.map((report) => ({ reportId: report.id, ready: report.status !== 'processing' && report.fileKey !== undefined }));
    },
  }),

  /** True if this chat was confirmed in the last 30 minutes. */
  isIdentityVerified: tool({
    input: none,
    output: z.boolean(),
    async run(_input, context) {
      return ((await context.store.conversations.get(context.conversationId))?.identityVerifiedUntil ?? '') > nowOf(context);
    },
  }),

  /** Sends a one-time code by SMS. Refuses when we hold no date of birth to check, or after too many wrong answers. */
  startIdentityCheck: tool({
    input: none,
    output: z.union([z.object({ codeHash: z.string(), expiresAt: iso }), z.object({ refused: z.enum(['no_birth_date', 'locked']) })]),
    async run(_input, context) {
      const [patient, conversation] = await Promise.all([context.store.patients.get(context.patientId), context.store.conversations.get(context.conversationId)]);
      if ((conversation?.identityLockedUntil ?? '') > nowOf(context)) return { refused: 'locked' as const };
      if (!patient?.dateOfBirth) return { refused: 'no_birth_date' as const };
      return sendCode(context);
    },
  }),

  checkCode: tool({
    input: z.object({ code: z.string(), codeHash: z.string() }),
    output: z.object({ ok: z.boolean(), locked: z.boolean() }),
    async run({ code, codeHash: expected }, context) {
      return codeHash(code, context) === expected ? { ok: true, locked: false } : recordFailure(context);
    },
  }),

  /** The second half of the identity check. Success opens health information in this chat for 30 minutes. */
  checkBirthDate: tool({
    input: z.object({ birthDate: z.iso.date() }),
    output: z.object({ ok: z.boolean(), locked: z.boolean() }),
    async run({ birthDate }, context) {
      const patient = await context.store.patients.get(context.patientId);
      if (!patient?.dateOfBirth || patient.dateOfBirth !== birthDate) return recordFailure(context);
      const now = context.services.clock.now();
      await context.store.conversations.update(context.conversationId, {
        identityVerifiedUntil: new Date(now.getTime() + IDENTITY_VALID_MS).toISOString(),
        identityFailures: undefined,
        identityLockedUntil: undefined,
        updatedAt: nowOf(context),
      });
      await context.store.patients.update(patient.id, { phoneVerifiedAt: nowOf(context), updatedAt: nowOf(context) });
      return { ok: true, locked: false };
    },
  }),

  shareReportLink: tool({
    input: z.object({ reportId: z.string() }),
    output: z.object({ url: z.string() }),
    async run({ reportId }, context) {
      // Checked again here, so no agent can skip the identity check by calling this tool directly.
      await requireIdentity(context);
      const report = await context.store.reports.get(reportId);
      if (report?.patientId !== context.patientId || report.fileKey === undefined) throw new Error('This report is not ready or belongs to another patient');
      const url = await createLink({ ...context.services, store: context.store, clinicId: context.clinicId }, { patientId: context.patientId, purpose: 'report', targetId: reportId, validMs: REPORT_LINK_MS });
      if (report.status === 'ready') await context.store.reports.update(reportId, { status: 'shared', sharedAt: nowOf(context), updatedAt: nowOf(context) });
      return { url };
    },
  }),

  /** The latest text a doctor left for this patient that has been announced. */
  findCareNote: tool({
    input: z.object({ carePlanId: z.string().optional() }),
    output: z.object({ carePlanId: z.string(), doctorId: z.string(), text: z.string() }).optional(),
    async run({ carePlanId }, context) {
      const plans = await context.store.carePlans.list({ where: { patientId: context.patientId }, orderBy: 'dueAt', descending: true });
      const plan = plans.find((item) => (carePlanId === undefined ? item.lastSentAt !== undefined && item.status !== 'stopped' : item.id === carePlanId));
      return plan && { carePlanId: plan.id, doctorId: plan.doctorId, text: plan.text };
    },
  }),

  createFormLink: tool({
    input: none,
    output: z.object({ url: z.string() }),
    async run(_input, context) {
      return { url: await createLink({ ...context.services, store: context.store, clinicId: context.clinicId }, { patientId: context.patientId, purpose: 'registration', validMs: FORM_LINK_MS }) };
    },
  }),

  /** Turns the record of a parent who wrote for the first time into the child's record, with the parent as guardian. */
  registerChild: tool({
    input: z.object({ name: z.string().min(1), birthDate: z.iso.date() }),
    output: z.union([z.object({ isMinor: z.boolean() }), z.object({ needsStaff: z.literal(true) })]),
    async run({ name, birthDate }, context) {
      const patient = await context.store.patients.get(context.patientId);
      const visits = await context.store.appointments.list({ where: { patientId: context.patientId }, limit: 1 });
      // A parent who is a patient too keeps their own record. Staff add the child.
      if (!patient || patient.dateOfBirth || visits.length > 0) return { needsStaff: true as const };
      const isMinor = ageOn(birthDate, context.services.clock.now()) < 18;
      await context.store.patients.update(patient.id, { name, dateOfBirth: birthDate, guardian: isMinor ? { name: patient.name, phone: patient.phone } : undefined, updatedAt: nowOf(context) });
      return { isMinor };
    },
  }),

  sendGuardianCode: tool({
    input: none,
    output: z.object({ codeHash: z.string(), expiresAt: iso }),
    run: (_input, context) => sendCode(context),
  }),

  recordGuardianConsent: tool({
    input: z.object({ code: z.string(), codeHash: z.string() }),
    output: z.object({ ok: z.boolean(), locked: z.boolean() }),
    async run({ code, codeHash: expected }, context) {
      if (codeHash(code, context) !== expected) return recordFailure(context);
      const [[clinic], patient] = await Promise.all([context.store.clinics.list({ limit: 1 }), context.store.patients.get(context.patientId)]);
      if (!clinic || !patient) throw new Error('This patient does not exist');
      await context.store.consents.insert({ ...stampOf(context), patientId: context.patientId, purpose: 'guardian', granted: true, channel: 'whatsapp', text: clinic.consentTexts.guardian[patient.language], recordedAt: nowOf(context) });
      await context.store.conversations.update(context.conversationId, { identityFailures: undefined, updatedAt: nowOf(context) });
      return { ok: true, locked: false };
    },
  }),

  listDues: tool({
    input: none,
    output: z.array(z.object({ invoiceId: z.string(), amountPaise: z.number() })),
    async run(_input, { store, patientId }) {
      return (await store.invoices.list({ where: { patientId, status: 'due' }, orderBy: 'dueAt' })).map((invoice) => ({ invoiceId: invoice.id, amountPaise: invoice.amountPaise }));
    },
  }),

  createPaymentLink: tool({
    input: z.object({ invoiceId: z.string() }),
    output: z.object({ url: z.string() }),
    async run({ invoiceId }, context) {
      const invoice = await context.store.invoices.get(invoiceId);
      if (invoice?.patientId !== context.patientId || invoice.status !== 'due') throw new Error('There is nothing to pay on this bill');
      return { url: await createLink({ ...context.services, store: context.store, clinicId: context.clinicId }, { patientId: context.patientId, purpose: 'payment', targetId: invoiceId, validMs: PAYMENT_LINK_MS }) };
    },
  }),

  /** The insurance claim status exactly as staff entered it. */
  claimStatus: tool({
    input: none,
    output: z.enum(['submitted', 'approved', 'rejected']).optional(),
    async run(_input, { store, patientId }) {
      const invoices = await store.invoices.list({ where: { patientId }, orderBy: 'updatedAt', descending: true });
      return invoices.map((invoice) => invoice.claimStatus).find((status) => status !== 'none');
    },
  }),

  saveRating: tool({
    input: z.object({ appointmentId: z.string(), rating: z.number().int().min(1).max(5), requestReview: z.boolean() }),
    output: z.object({ feedbackId: z.string() }),
    async run({ appointmentId, rating, requestReview }, context) {
      await ownAppointment(appointmentId, context);
      const isPoor = rating <= POOR_RATING;
      const feedback = await context.store.feedback.insert({
        ...stampOf(context),
        patientId: context.patientId,
        appointmentId,
        rating,
        escalatedAt: isPoor ? nowOf(context) : undefined,
        reviewRequestedAt: !isPoor && requestReview ? nowOf(context) : undefined,
      });
      return { feedbackId: feedback.id };
    },
  }),

  saveFeedbackComment: tool({
    input: z.object({ feedbackId: z.string(), comment: z.string().max(2_000) }),
    output: none,
    async run({ feedbackId, comment }, context) {
      const feedback = await context.store.feedback.get(feedbackId);
      if (feedback?.patientId !== context.patientId) throw new Error('This feedback belongs to another patient');
      await context.store.feedback.update(feedbackId, { comment, updatedAt: nowOf(context) });
      return {};
    },
  }),
} as const;

/** Ratings up to this one go to the manager and never lead to a review request. */
export const POOR_RATING = 3;

export type ToolName = keyof typeof tools;
export type ToolInput<Name extends ToolName> = z.input<(typeof tools)[Name]['input']>;
export type ToolOutput<Name extends ToolName> = z.output<(typeof tools)[Name]['output']>;

/** Tools each agent may use. Anything not listed is refused. */
export const ALLOWED_TOOLS: Readonly<Partial<Record<AgentId, readonly ToolName[]>>> = {
  front_desk: ['lookupClinic', 'lookupKnowledge'],
  scheduler: ['findSlots', 'bookAppointment', 'nextAppointment', 'lastDoctor', 'cancelAppointment', 'joinWaitlist', 'settleOffer'],
  pre_visit: ['createFormLink', 'lookupClinic', 'lookupKnowledge', 'registerChild', 'sendGuardianCode', 'recordGuardianConsent'],
  reports: ['findReports', 'isIdentityVerified', 'startIdentityCheck', 'checkCode', 'checkBirthDate', 'shareReportLink'],
  follow_up: ['findCareNote', 'isIdentityVerified', 'startIdentityCheck', 'checkCode', 'checkBirthDate'],
  billing: ['listDues', 'createPaymentLink', 'claimStatus'],
  feedback: ['lookupClinic', 'saveRating', 'saveFeedbackComment'],
};

export class ToolRunner {
  readonly calls: { name: string; ok: boolean }[] = [];
  readonly #agent: AgentId;
  readonly #context: ToolContext;

  constructor(agent: AgentId, context: ToolContext) {
    this.#agent = agent;
    this.#context = context;
  }

  async use<Name extends ToolName>(name: Name, input: ToolInput<Name>): Promise<ToolOutput<Name>> {
    const call = { name, ok: false };
    this.calls.push(call);
    if (!ALLOWED_TOOLS[this.#agent]?.includes(name)) throw new Error(`The ${this.#agent} agent may not use ${name}`);
    const definition = tools[name] as unknown as Tool<z.ZodType, z.ZodType>;
    const output = definition.output.parse(await definition.run(definition.input.parse(input), this.#context));
    call.ok = true;
    return output as ToolOutput<Name>;
  }
}
