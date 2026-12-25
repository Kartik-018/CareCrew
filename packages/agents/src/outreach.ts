import {
  DAY_MS,
  freeSlots,
  HOUR_MS,
  inDaytime,
  istDayAt,
  MINUTE_MS,
  newId,
  type Appointment,
  type CarePlan,
  type Doctor,
  type Invoice,
  type Job,
  type JobHandler,
  type JobQueue,
  type Language,
} from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { cleanUp, type ClinicStore } from '@carecrew/store';
import { createLink } from './links';
import type { Outbox, SendOptions } from './outbox';
import type { Services, Thread } from './services';
import { languageFor } from './settings';
import { TemplateSync } from './template-sync';
import { fillTemplate } from './templates';
import { announceFreeSlot, cancelReminders, FORM_LINK_MS, nextToken, scheduleReminders } from './tools';
import { formatDay, formatRupees, formatTime, TEMPLATES, templateText, wording, type TemplateName } from './wording';

const FEEDBACK_AFTER_MS = 3 * HOUR_MS;
const RATING_VALID_MS = 3 * DAY_MS;
const OFFER_VALID_MS = 30 * MINUTE_MS;
/** A time closer than this is too late to offer to someone at home. */
const MIN_NOTICE_MS = 45 * MINUTE_MS;
const FOLLOW_UP_NOTICE_DAYS = 2;
const PAYMENT_REMINDER_GAP_MS = 7 * DAY_MS;
const MAX_PAYMENT_REMINDERS = 3;
const PAYMENT_LINK_MS = 7 * DAY_MS;
const CLEAN_UP_HOUR = 3;
const TEMPLATE_CHECK_HOUR = 9;

/** Messages the clinic starts: reminders, notices and offers. Each one still goes through the Supervisor. */
export class Outreach {
  readonly #services: Services;
  readonly #outbox: Outbox;
  readonly #queue: JobQueue;

  constructor(services: Services, outbox: Outbox, queue: JobQueue) {
    this.#services = services;
    this.#outbox = outbox;
    this.#queue = queue;
  }

  /** What each scheduled job does. A job may run twice after a crash, so each one checks that it is still needed. */
  static handlers(outreach: () => Outreach): Readonly<Record<string, JobHandler>> {
    return {
      appointment_reminder: (job) => outreach().#appointmentReminder(job),
      feedback_request: (job) => outreach().#feedbackRequest(job),
      care_plan: (job) => outreach().#carePlan(job),
      payment_due: (job) => outreach().#paymentReminder(job),
      waitlist_fill: (job) => outreach().#fillFromWaitlist(job),
      waitlist_expire: (job) => outreach().#expireOffer(job),
      clean_up: (job) => outreach().#cleanUp(job),
      check_templates: (job) => outreach().#checkTemplates(job),
    };
  }

  /** The conversation with a patient, created if they have never written. */
  async threadFor(clinicId: string, patientId: string): Promise<Thread> {
    const store = this.#services.store.forClinic(clinicId);
    const [[clinic], patient, [existing]] = await Promise.all([store.clinics.list({ limit: 1 }), store.patients.get(patientId), store.conversations.list({ where: { patientId }, limit: 1 })]);
    if (!clinic || !patient) throw new Error('This patient does not exist');
    const now = this.#now().toISOString();
    const conversation = existing ?? (await store.conversations.insert({ id: newId(), clinicId, createdAt: now, updatedAt: now, patientId, status: 'new' }));
    return { clinic, store, patient, conversation };
  }

  async reportReady(clinicId: string, reportId: string): Promise<Verdict | undefined> {
    const report = await this.#services.store.forClinic(clinicId).reports.get(reportId);
    if (report?.status !== 'ready') throw new Error('This report is not ready to send');
    const thread = await this.threadFor(clinicId, report.patientId);
    // The name of the test is left out, because the patient has not confirmed who they are yet.
    return this.#start(thread, 'report_ready', () => [thread.clinic.name]);
  }

  /** After a completed visit: asks for feedback a few hours later, in the daytime. */
  async visitCompleted(appointment: Appointment): Promise<void> {
    const runAt = inDaytime(new Date(this.#now().getTime() + FEEDBACK_AFTER_MS));
    await this.#queue.add({ clinicId: appointment.clinicId, type: 'feedback_request', payload: { appointmentId: appointment.id }, runAt, key: `feedback:${appointment.id}` });
  }

  async visitMissed(appointment: Appointment): Promise<Verdict | undefined> {
    const thread = await this.threadFor(appointment.clinicId, appointment.patientId);
    const doctor = await this.#doctor(thread.store, appointment.doctorId);
    return doctor && this.#start(thread, 'missed_visit', () => [doctor.name]);
  }

  /** Staff moved a visit. The patient is told, reminders move too, and the old time is offered to the waitlist. */
  async visitMoved(before: Appointment, after: Appointment): Promise<Verdict | undefined> {
    await scheduleReminders(this.#queue, after, this.#now());
    await announceFreeSlot(this.#queue, before, this.#now());
    const thread = await this.threadFor(after.clinicId, after.patientId);
    const doctor = await this.#doctor(thread.store, after.doctorId);
    return doctor && this.#start(thread, 'visit_moved', (language) => [doctor.name, formatTime(after.startsAt, language), String(after.token)]);
  }

  /** Staff cancelled a visit. The patient is told, so nobody travels for nothing, and the time goes to the waitlist. */
  async visitCancelled(appointment: Appointment): Promise<Verdict | undefined> {
    await cancelReminders(this.#queue, appointment);
    await this.timeFreed(appointment);
    const thread = await this.threadFor(appointment.clinicId, appointment.patientId);
    const doctor = await this.#doctor(thread.store, appointment.doctorId);
    return doctor && this.#start(thread, 'visit_cancelled', (language) => [doctor.name, formatTime(appointment.startsAt, language)]);
  }

  /** Offers a time that has become free to the waitlist. */
  async timeFreed(slot: Pick<Appointment, 'clinicId' | 'doctorId' | 'startsAt'>): Promise<void> {
    await announceFreeSlot(this.#queue, slot, this.#now());
  }

  nextToken(store: ClinicStore, doctorId: string, start: Date): Promise<number> {
    return nextToken(store, doctorId, start);
  }

  async scheduleBooked(appointment: Appointment): Promise<void> {
    await scheduleReminders(this.#queue, appointment, this.#now());
  }

  /** Follow-ups and vaccinations are announced two days early. Care reminders go out at the time the doctor chose. */
  async scheduleCarePlan(plan: CarePlan): Promise<void> {
    const due = new Date(plan.dueAt);
    const early = plan.kind === 'care_reminder' ? due : istDayAt(due, -FOLLOW_UP_NOTICE_DAYS, 10);
    const runAt = early > this.#now() ? early : inDaytime(due > this.#now() ? this.#now() : due);
    await this.#queue.add({ clinicId: plan.clinicId, type: 'care_plan', payload: { carePlanId: plan.id }, runAt, key: `care_plan:${plan.id}` });
  }

  async stopCarePlan(plan: CarePlan): Promise<void> {
    await this.#queue.cancel(plan.clinicId, `care_plan:${plan.id}`);
  }

  async schedulePaymentReminder(invoice: Invoice): Promise<void> {
    const runAt = inDaytime(new Date(Math.max(Date.parse(invoice.dueAt) + DAY_MS, this.#now().getTime())));
    await this.#queue.add({ clinicId: invoice.clinicId, type: 'payment_due', payload: { invoiceId: invoice.id }, runAt, key: `payment:${invoice.id}` });
  }

  async stopPaymentReminders(invoice: Invoice): Promise<void> {
    await this.#queue.cancel(invoice.clinicId, `payment:${invoice.id}`);
  }

  async remindAboutPayment(clinicId: string, invoiceId: string): Promise<Verdict | undefined> {
    const store = this.#services.store.forClinic(clinicId);
    const invoice = await store.invoices.get(invoiceId);
    if (invoice?.status !== 'due') throw new Error('There is nothing to pay on this bill');
    const thread = await this.threadFor(clinicId, invoice.patientId);
    const url = await createLink({ ...this.#services, store, clinicId }, { patientId: invoice.patientId, purpose: 'payment', targetId: invoice.id, validMs: PAYMENT_LINK_MS });
    const verdict = await this.#start(thread, 'payment_due', () => [thread.clinic.name, formatRupees(invoice.amountPaise), url], { isPersonal: true });
    if (verdict?.decision === 'send') await store.invoices.update(invoice.id, { remindersSent: (invoice.remindersSent ?? 0) + 1, updatedAt: this.#now().toISOString() });
    return verdict;
  }

  async paymentReceived(invoice: Invoice): Promise<Verdict | undefined> {
    await this.stopPaymentReminders(invoice);
    const thread = await this.threadFor(invoice.clinicId, invoice.patientId);
    const text = wording.paymentReceived[thread.patient.language](formatRupees(invoice.amountPaise));
    // A receipt is polite but not essential, so nothing is sent if the 24 hours have passed.
    const inWindow = thread.conversation.lastInboundAt !== undefined && this.#now().getTime() - Date.parse(thread.conversation.lastInboundAt) < DAY_MS;
    return inWindow ? this.#outbox.send(thread, { kind: 'agent', agent: 'billing' }, { text }, { trigger: 'payment_received' }) : undefined;
  }

  /** After a first booking: the registration form and the clinic's own instructions. Sent once while the form is open. */
  async prepareVisit(thread: Thread): Promise<void> {
    const { store, patient, clinic } = thread;
    if (patient.dateOfBirth && !patient.guardian) return;
    const open = await store.links.list({ where: { patientId: patient.id, purpose: 'registration' } });
    if (open.some((link) => link.expiresAt > this.#now().toISOString() || link.usedAt !== undefined)) return;
    const url = await createLink({ ...this.#services, store, clinicId: clinic.id }, { patientId: patient.id, purpose: 'registration', validMs: FORM_LINK_MS });
    const first = (await store.knowledge.list({ where: { kind: 'preparation' } })).find((entry) => /first visit/i.test(entry.title));
    const { language } = patient;
    const text = [wording.registration[language](url), ...(first ? [wording.preparation[language](clinic.name, first.body)] : [])].join('\n\n');
    await this.#outbox.send(thread, { kind: 'agent', agent: 'pre_visit' }, { text }, { trigger: 'visit_booked', quotes: first && { knowledgeIds: [first.id] } });
  }

  /** Used when WhatsApp could not deliver a visit reminder. Returns false if an SMS could not go out either. */
  async remindBySms({ clinic, patient, store, conversation }: Thread): Promise<boolean> {
    const visits = await store.appointments.list({ where: { patientId: patient.id, status: 'booked' }, orderBy: 'startsAt' });
    const next = visits.find((visit) => visit.startsAt > this.#now().toISOString());
    if (!next || !patient.phone || patient.optedOutAt) return false;
    const time = formatTime(next.startsAt, 'en');
    try {
      await this.#services.sms.send({ kind: 'reminder', to: patient.phone, clinic: clinic.name, time, phone: clinic.phone, text: `Reminder from ${clinic.name}: your visit is on ${time}. To change it, call ${clinic.phone}.` });
    } catch (error) {
      this.#services.onError(error);
      return false;
    }
    await this.#outbox.log({ clinic, patient, store, conversation }, { agent: 'scheduler', trigger: 'delivery', input: '', decision: 'reminder_by_sms' });
    return true;
  }

  /** Removes old records every night, as the clinic's retention setting says. */
  async scheduleCleanUp(clinicId: string): Promise<void> {
    await this.#queue.add({ clinicId, type: 'clean_up', payload: {}, runAt: istDayAt(this.#now(), 1, CLEAN_UP_HOUR), key: 'clean_up' });
  }

  /** WhatsApp also tells us about its decisions, but a missed message must not leave a template waiting for ever. */
  async scheduleTemplateCheck(clinicId: string): Promise<void> {
    if (this.#services.templates) await this.#queue.add({ clinicId, type: 'check_templates', payload: {}, runAt: istDayAt(this.#now(), 1, TEMPLATE_CHECK_HOUR), key: 'check_templates' });
  }

  async #checkTemplates({ clinicId }: Job): Promise<void> {
    const sync = TemplateSync.from(this.#services);
    await sync?.submit(clinicId, 'proposed');
    await sync?.refresh(clinicId);
    await this.scheduleTemplateCheck(clinicId);
  }

  #now(): Date {
    return this.#services.clock.now();
  }

  async #doctor(store: ClinicStore, doctorId: string): Promise<Doctor | undefined> {
    return store.doctors.get(doctorId);
  }

  /**
   * Sends a message the clinic starts, unless the agent is switched off or staff have taken over the chat.
   * Working hours do not hold it back, because a reminder that arrives late is no use.
   */
  async #start(thread: Thread, name: TemplateName, valuesIn: (language: Language) => string[], options: Pick<SendOptions, 'asks' | 'quotes' | 'isPersonal'> = {}): Promise<Verdict | undefined> {
    if (thread.conversation.agentsPausedAt) return undefined;
    const { agent } = TEMPLATES[name];
    const [setting] = await thread.store.agentSettings.list({ where: { agent }, limit: 1 });
    if (setting?.enabled === false) return undefined;
    const language = languageFor(setting, thread.patient.language);
    const values = valuesIn(language);
    const [stored] = await thread.store.templates.list({ where: { name, language }, limit: 1 });
    const text = stored ? fillTemplate(stored.body, values) : templateText(name, language, values);
    return this.#outbox.send({ ...thread, patient: { ...thread.patient, language } }, { kind: 'agent', agent }, { text }, { trigger: name, template: { name, values }, ...options });
  }

  async #appointmentReminder(job: Job): Promise<void> {
    const store = this.#services.store.forClinic(job.clinicId);
    const appointment = await store.appointments.get(String(job.payload['appointmentId']));
    if (appointment?.status !== 'booked' || appointment.startsAt <= this.#now().toISOString()) return;
    const doctor = await this.#doctor(store, appointment.doctorId);
    if (!doctor) return;
    const thread = await this.threadFor(job.clinicId, appointment.patientId);
    const verdict = await this.#start(thread, 'appointment_reminder', (language) => [doctor.name, formatTime(appointment.startsAt, language), String(appointment.token)]);
    if (verdict?.violations.some(({ policy }) => policy === 'not_delivered')) await this.remindBySms(thread);
  }

  async #feedbackRequest(job: Job): Promise<void> {
    const store = this.#services.store.forClinic(job.clinicId);
    const appointment = await store.appointments.get(String(job.payload['appointmentId']));
    if (appointment?.status !== 'completed') return;
    const [answered] = await store.feedback.list({ where: { appointmentId: appointment.id }, limit: 1 });
    const doctor = await this.#doctor(store, appointment.doctorId);
    if (answered || !doctor) return;
    const thread = await this.threadFor(job.clinicId, appointment.patientId);
    await this.#start(thread, 'feedback_request', () => [doctor.name], {
      asks: { kind: 'rating', appointmentId: appointment.id, expiresAt: new Date(this.#now().getTime() + RATING_VALID_MS).toISOString() },
    });
  }

  async #carePlan(job: Job): Promise<void> {
    const store = this.#services.store.forClinic(job.clinicId);
    const plan = await store.carePlans.get(String(job.payload['carePlanId']));
    const doctor = plan && (await this.#doctor(store, plan.doctorId));
    if (!plan || !doctor || (plan.status !== 'scheduled' && plan.status !== 'sent')) return;
    const thread = await this.threadFor(job.clinicId, plan.patientId);
    const now = this.#now();
    if (plan.kind === 'follow_up') {
      const visits = await store.appointments.list({ where: { patientId: plan.patientId, doctorId: plan.doctorId, status: 'booked' } });
      if (visits.some((visit) => visit.startsAt > now.toISOString())) {
        await store.carePlans.update(plan.id, { status: 'done', updatedAt: now.toISOString() });
        return;
      }
    }
    const verdict = await this.#start(thread, ...this.#careMessage(thread, plan, doctor));
    if (!verdict) {
      // The chat is with staff right now. Try again tomorrow, so the reminder is not lost.
      await this.#queue.add({ clinicId: job.clinicId, type: job.type, payload: job.payload, runAt: new Date(now.getTime() + DAY_MS), key: job.key });
      return;
    }
    // A blocked reminder stays open, so staff can see that the patient has not had it.
    if (verdict.decision === 'block') return;
    const repeats = plan.repeatDays !== undefined;
    const updated = await store.carePlans.update(plan.id, {
      lastSentAt: now.toISOString(),
      status: repeats ? 'scheduled' : 'sent',
      dueAt: repeats ? new Date(Date.parse(plan.dueAt) + (plan.repeatDays ?? 0) * DAY_MS).toISOString() : plan.dueAt,
      updatedAt: now.toISOString(),
    });
    if (repeats) await this.scheduleCarePlan(updated);
  }

  #careMessage({ patient }: Thread, plan: CarePlan, doctor: Doctor): [TemplateName, (language: Language) => string[], Pick<SendOptions, 'quotes'>] {
    if (plan.kind === 'follow_up') return ['follow_up_due', (language) => [doctor.name, formatDay(plan.dueAt, language)], {}];
    // The doctor's text can describe someone's health, so it goes only to a phone that has been confirmed.
    return patient.phoneVerifiedAt === undefined ? ['care_notice', () => [doctor.name], {}] : ['care_reminder', () => [doctor.name, plan.text], { quotes: { carePlanIds: [plan.id] } }];
  }

  async #paymentReminder(job: Job): Promise<void> {
    const store = this.#services.store.forClinic(job.clinicId);
    const invoice = await store.invoices.get(String(job.payload['invoiceId']));
    if (invoice?.status !== 'due' || (invoice.remindersSent ?? 0) >= MAX_PAYMENT_REMINDERS) return;
    await this.remindAboutPayment(job.clinicId, invoice.id);
    if ((invoice.remindersSent ?? 0) + 1 >= MAX_PAYMENT_REMINDERS) return;
    await this.#queue.add({ clinicId: job.clinicId, type: 'payment_due', payload: job.payload, runAt: new Date(this.#now().getTime() + PAYMENT_REMINDER_GAP_MS), key: `payment:${invoice.id}` });
  }

  /** Offers a free time to the first person waiting for it. */
  async #fillFromWaitlist(job: Job): Promise<void> {
    const now = this.#now();
    // Nobody wants an offer at night, so it waits for the morning if the time is still worth offering then.
    const daytime = inDaytime(now);
    if (daytime > now) {
      await this.#queue.add({ clinicId: job.clinicId, type: job.type, payload: job.payload, runAt: daytime, key: job.key });
      return;
    }
    const store = this.#services.store.forClinic(job.clinicId);
    const doctorId = String(job.payload['doctorId']);
    const slot = String(job.payload['slot']);
    const doctor = await this.#doctor(store, doctorId);
    if (!doctor || Date.parse(slot) - now.getTime() < MIN_NOTICE_MS) return;
    const booked = await store.appointments.list({ where: { doctorId, status: 'booked' } });
    if (freeSlots(doctor, booked, new Date(slot), new Date(Date.parse(slot) + 1), now).length === 0) return;
    const waiting = await store.waitlist.list({ where: { doctorId, status: 'waiting' } });
    for (const entry of waiting.filter((item) => item.from <= slot && slot < item.until)) {
      const thread = await this.threadFor(job.clinicId, entry.patientId);
      const expiresAt = new Date(now.getTime() + OFFER_VALID_MS);
      const verdict = await this.#start(thread, 'slot_opened', (language) => [doctor.name, formatTime(slot, language)], {
        asks: { kind: 'waitlist_offer', waitlistId: entry.id, doctorId, slot, expiresAt: expiresAt.toISOString() },
      });
      // Someone who cannot be messaged is skipped, so the time still reaches the next person.
      if (verdict?.decision !== 'send') continue;
      await store.waitlist.update(entry.id, { status: 'offered', offeredSlotAt: slot, updatedAt: now.toISOString() });
      await this.#queue.add({ clinicId: job.clinicId, type: 'waitlist_expire', payload: { waitlistId: entry.id }, runAt: expiresAt, key: `waitlist_expire:${entry.id}` });
      return;
    }
  }

  async #cleanUp({ clinicId }: Job): Promise<void> {
    const store = this.#services.store.forClinic(clinicId);
    const [clinic] = await store.clinics.list({ limit: 1 });
    if (!clinic) return;
    const { patients, messages, logs } = await cleanUp(store, this.#services.store.files, clinic, this.#now());
    const now = this.#now().toISOString();
    if (patients + messages + logs > 0) await store.auditLog.insert({ id: newId(), clinicId, createdAt: now, updatedAt: now, actor: { kind: 'system' }, action: 'delete', entity: 'patients', detail: `Nightly clean-up: ${patients} patients, ${messages} messages, ${logs} log entries` });
    // If this night fails after every retry, the next start of the app plans it again.
    await this.scheduleCleanUp(clinicId);
  }

  async #expireOffer(job: Job): Promise<void> {
    const store = this.#services.store.forClinic(job.clinicId);
    const entry = await store.waitlist.get(String(job.payload['waitlistId']));
    if (entry?.status !== 'offered' || !entry.offeredSlotAt) return;
    await store.waitlist.update(entry.id, { status: 'expired', updatedAt: this.#now().toISOString() });
    await announceFreeSlot(this.#queue, { clinicId: job.clinicId, doctorId: entry.doctorId, startsAt: entry.offeredSlotAt }, this.#now());
  }
}
