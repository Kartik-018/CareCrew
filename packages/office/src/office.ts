import type { Pipeline } from '@carecrew/agents';
import {
  DAY_MS,
  newId,
  type Approval,
  type Clock,
  type Conversation,
  type Doctor,
  type EmergencyAlert,
  type Entities,
  type Handoff,
  type Message,
  type Patient,
} from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { AccessDenied, assertCan, can, canSeePatient, maskName, maskPhone, type Permission, type StaffIdentity } from '@carecrew/security';
import type { ClinicStore, Store } from '@carecrew/store';

export type ConversationFilter = 'all' | 'new' | 'booked' | 'needs_staff' | 'emergency';

export interface PatientSummary {
  id: string;
  name: string;
  phone: string;
}

export interface ThreadMessage {
  id: string;
  from: 'patient' | 'staff' | 'agent';
  agent?: string;
  /** Missing when this person may not read it. */
  text?: string;
  at: string;
}

export interface QueueItem {
  id: string;
  conversationId: string;
  patient: PatientSummary;
  text?: string;
  topics: string[];
  blockedReason?: string;
  at: string;
}

export interface Metrics {
  /** Seconds. Missing when nobody wrote in the period. */
  medianFirstReply?: number;
  automaticReplies: number;
  bookings: number;
  hoursSavedEstimate: number;
  noShowPercent?: number;
  stoppedBySupervisor: number;
  duePaise: number;
}

const METRIC_DAYS = 7;
/** Rough front-desk time per task. Shown as an estimate. */
const MINUTES_PER_REPLY = 2;
const MINUTES_PER_BOOKING = 4;

/** Everything staff can see and do. Each method checks the role and records who did what. */
export class Office {
  readonly #store: ClinicStore;
  readonly #clock: Clock;
  readonly #pipeline: Pipeline;
  readonly #staff: StaffIdentity;

  constructor(options: { store: Store; clock: Clock; pipeline: Pipeline; staff: StaffIdentity }) {
    // The clinic always comes from the signed-in person, never from a request.
    this.#store = options.store.forClinic(options.staff.clinicId);
    this.#clock = options.clock;
    this.#pipeline = options.pipeline;
    this.#staff = options.staff;
  }

  allows(permission: Permission): boolean {
    return can(this.#staff, permission);
  }

  async conversations(filter: ConversationFilter = 'all'): Promise<{ id: string; patient: PatientSummary; status: Conversation['status']; paused: boolean; preview?: string; at: string }[]> {
    await this.#require('patients.view', 'conversations');
    const [conversations, patients] = await Promise.all([
      this.#store.conversations.list({ where: filter === 'all' ? {} : { status: filter }, orderBy: 'updatedAt', descending: true }),
      this.#visiblePatients(),
    ]);
    const visible = conversations.flatMap((conversation) => {
      const patient = patients.get(conversation.patientId);
      return patient ? [{ conversation, patient }] : [];
    });
    const latest = new Map<string, Message>();
    for (const message of await this.#store.messages.list({ orderBy: 'sentAt' })) latest.set(message.conversationId, message);
    await this.#audit('view', 'conversations');
    return visible.map(({ conversation, patient }) => {
      const message = latest.get(conversation.id);
      return {
        id: conversation.id,
        patient: this.#summary(patient),
        status: conversation.status,
        paused: conversation.agentsPausedAt !== undefined,
        preview: message && this.#readable(message),
        at: message?.sentAt ?? conversation.updatedAt,
      };
    });
  }

  async thread(conversationId: string): Promise<{ id: string; patient: PatientSummary; status: Conversation['status']; paused: boolean; canReply: boolean; messages: ThreadMessage[]; runs: { id: string; agent: string; decision: string; at: string }[] }> {
    await this.#require('patients.view', 'conversations', conversationId);
    const { conversation, patient } = await this.#openConversation(conversationId);
    const [messages, runs] = await Promise.all([
      this.#store.messages.list({ where: { conversationId }, orderBy: 'sentAt' }),
      this.#store.agentRuns.list({ where: { conversationId } }),
    ]);
    await this.#audit('view', 'conversations', conversationId, patient.id);
    return {
      id: conversation.id,
      patient: this.#summary(patient),
      status: conversation.status,
      paused: conversation.agentsPausedAt !== undefined,
      canReply: this.allows('conversations.reply'),
      messages: messages.map((message) => ({
        id: message.id,
        from: message.author.kind,
        agent: message.author.kind === 'agent' ? message.author.agent : undefined,
        text: this.#readable(message),
        at: message.sentAt,
      })),
      runs: runs.map((run) => ({ id: run.id, agent: run.agent, decision: run.decision.split(':')[0] ?? run.decision, at: run.createdAt })),
    };
  }

  /** Sends a front-desk reply and closes the front-desk items it answers. */
  async reply(conversationId: string, text: string): Promise<Verdict> {
    await this.#require('conversations.reply', 'conversations', conversationId);
    const { patient } = await this.#openConversation(conversationId);
    const verdict = await this.#pipeline.sendStaffReply(this.#staff.clinicId, conversationId, this.#staff.staffId, this.#textOf(text));
    if (verdict.decision !== 'send') return verdict;
    await this.#closeHandoffs(conversationId, 'front_desk');
    await this.#audit('message', 'conversations', conversationId, patient.id);
    return verdict;
  }

  async setPaused(conversationId: string, paused: boolean): Promise<void> {
    await this.#require('conversations.reply', 'conversations', conversationId);
    const { conversation, patient } = await this.#openConversation(conversationId);
    if (conversation.status === 'emergency') throw new Error('Close the emergency first. The agents stay paused until then');
    await this.#store.conversations.update(conversationId, { agentsPausedAt: paused ? this.#now() : undefined, updatedAt: this.#now() });
    await this.#audit('update', 'conversations', conversationId, patient.id, paused ? 'Paused the agents' : 'Resumed the agents');
  }

  /** Messages waiting for the front desk. */
  async frontDeskQueue(): Promise<QueueItem[]> {
    return this.#queue('front_desk', 'conversations.reply');
  }

  /** Medical questions waiting for a doctor or nurse. */
  async clinicalInbox(): Promise<QueueItem[]> {
    return this.#queue('clinical', 'clinical.view');
  }

  /** Sends a doctor's or nurse's answer exactly as written and marks the question answered. */
  async answerClinical(handoffId: string, text: string): Promise<Verdict> {
    await this.#require('clinical.reply', 'handoffs', handoffId);
    const handoff = await this.#openClinical(handoffId);
    const verdict = await this.#pipeline.sendStaffReply(this.#staff.clinicId, handoff.conversationId, this.#staff.staffId, this.#textOf(text), true);
    if (verdict.decision === 'send') await this.#finish(handoff, 'answered', 'message');
    return verdict;
  }

  async markHandled(handoffId: string): Promise<void> {
    await this.#require('clinical.reply', 'handoffs', handoffId);
    await this.#finish(await this.#openClinical(handoffId), 'closed', 'update');
  }

  async approvals(): Promise<(QueueItem & { agent: string; canDecide: boolean })[]> {
    await this.#require('approvals.decide', 'approvals');
    const [pending, patients] = await Promise.all([this.#store.approvals.list({ where: { status: 'pending' } }), this.#allPatients()]);
    await this.#audit('view', 'approvals');
    return pending.flatMap((approval) => {
      const patient = patients.get(approval.patientId);
      if (!patient) return [];
      return [
        {
          id: approval.id,
          conversationId: approval.conversationId,
          patient: this.#summary(patient),
          text: approval.draft,
          topics: [],
          blockedReason: approval.reason,
          at: approval.createdAt,
          agent: approval.agent,
          canDecide: this.#mayDecide(approval),
        },
      ];
    });
  }

  async approve(approvalId: string, editedText?: string): Promise<Verdict> {
    const approval = await this.#pendingApproval(approvalId);
    const edited = editedText === undefined || editedText.trim() === approval.draft ? undefined : this.#textOf(editedText);
    const verdict = await this.#pipeline.approve(this.#staff.clinicId, approvalId, this.#staff.staffId, edited);
    if (verdict.decision === 'send') await this.#audit('message', 'approvals', approvalId, approval.patientId, edited === undefined ? 'Approved' : 'Approved with changes');
    return verdict;
  }

  async reject(approvalId: string, note: string): Promise<void> {
    const approval = await this.#pendingApproval(approvalId);
    await this.#store.approvals.update(approvalId, { status: 'rejected', decidedBy: this.#staff.staffId, note: this.#textOf(note), updatedAt: this.#now() });
    await this.#audit('update', 'approvals', approvalId, approval.patientId, 'Rejected');
  }

  async emergencies(): Promise<{ id: string; conversationId: string; level: EmergencyAlert['level']; status: EmergencyAlert['status']; categories: string[]; patient: PatientSummary; text?: string; closingNote?: string; at: string }[]> {
    await this.#require('emergencies.handle', 'emergencyAlerts');
    const [alerts, patients] = await Promise.all([this.#store.emergencyAlerts.list({ descending: true }), this.#allPatients()]);
    const rows = await Promise.all(
      alerts.map(async (alert) => {
        const patient = patients.get(alert.patientId);
        if (!patient) return undefined;
        const isOpen = alert.status !== 'closed';
        const message = await this.#store.messages.get(alert.messageId);
        return {
          id: alert.id,
          conversationId: alert.conversationId,
          level: alert.level,
          status: alert.status,
          categories: alert.categories,
          // Whoever is there must be able to call the patient, so an open emergency shows full details to every role.
          patient: isOpen ? { id: patient.id, name: patient.name, phone: patient.phone } : this.#summary(patient),
          text: isOpen || this.allows('clinical.view') ? message?.text : undefined,
          closingNote: alert.closingNote,
          at: alert.createdAt,
        };
      }),
    );
    await this.#audit('view', 'emergencyAlerts');
    return rows.filter((row) => row !== undefined);
  }

  async acknowledgeEmergency(alertId: string): Promise<void> {
    await this.#require('emergencies.handle', 'emergencyAlerts', alertId);
    const alert = await this.#store.emergencyAlerts.get(alertId);
    if (alert?.status !== 'active') return;
    await this.#store.emergencyAlerts.update(alertId, { status: 'acknowledged', acknowledgedBy: this.#staff.staffId, acknowledgedAt: this.#now(), updatedAt: this.#now() });
    await this.#audit('update', 'emergencyAlerts', alertId, alert.patientId, 'Acknowledged');
  }

  /** Closes an alert with a note. The agents resume only when no other emergency is open for this patient. */
  async closeEmergency(alertId: string, note: string): Promise<void> {
    await this.#require('emergencies.handle', 'emergencyAlerts', alertId);
    const alert = await this.#store.emergencyAlerts.get(alertId);
    if (!alert || alert.status === 'closed') return;
    await this.#store.emergencyAlerts.update(alertId, { status: 'closed', closedBy: this.#staff.staffId, closingNote: this.#textOf(note), updatedAt: this.#now() });
    const others = await this.#store.emergencyAlerts.list({ where: { conversationId: alert.conversationId, level: 'emergency' } });
    if (alert.level === 'emergency' && others.every((other) => other.status === 'closed')) {
      await this.#store.conversations.update(alert.conversationId, { status: 'open', agentsPausedAt: undefined, updatedAt: this.#now() });
    }
    await this.#audit('update', 'emergencyAlerts', alertId, alert.patientId, 'Closed');
  }

  /** Counts only. Nothing here identifies a patient. */
  async metrics(): Promise<Metrics> {
    await this.#require('metrics.view', 'metrics');
    const since = new Date(this.#clock.now().getTime() - METRIC_DAYS * DAY_MS).toISOString();
    const [messages, runs, visits, invoices] = await Promise.all([
      this.#store.messages.list({ orderBy: 'sentAt' }),
      this.#store.agentRuns.list(),
      this.#store.appointments.list(),
      this.#store.invoices.list({ where: { status: 'due' } }),
    ]);
    const waits: number[] = [];
    const waitingSince = new Map<string, string>();
    for (const message of messages.filter((item) => item.sentAt >= since)) {
      const start = waitingSince.get(message.conversationId);
      if (message.direction === 'inbound') {
        if (start === undefined) waitingSince.set(message.conversationId, message.sentAt);
      } else if (start !== undefined) {
        waits.push((Date.parse(message.sentAt) - Date.parse(start)) / 1000);
        waitingSince.delete(message.conversationId);
      }
    }
    waits.sort((a, b) => a - b);
    const recent = runs.filter((run) => run.createdAt >= since);
    const automaticReplies = recent.filter((run) => run.decision === 'send').length;
    const bookings = recent.filter((run) => run.tools.some((tool) => tool.name === 'bookAppointment' && tool.ok)).length;
    const finished = visits.filter((visit) => visit.status === 'completed' || visit.status === 'no_show');
    return {
      medianFirstReply: waits[Math.floor(waits.length / 2)],
      automaticReplies,
      bookings,
      hoursSavedEstimate: Math.round(((automaticReplies * MINUTES_PER_REPLY + bookings * MINUTES_PER_BOOKING) / 60) * 10) / 10,
      noShowPercent: finished.length === 0 ? undefined : Math.round((finished.filter((visit) => visit.status === 'no_show').length / finished.length) * 100),
      stoppedBySupervisor: recent.filter((run) => run.decision === 'block').length,
      duePaise: invoices.reduce((sum, invoice) => sum + invoice.amountPaise, 0),
    };
  }

  #now(): string {
    return this.#clock.now().toISOString();
  }

  #textOf(text: string): string {
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 4_000) throw new Error('Write between 1 and 4,000 characters');
    return trimmed;
  }

  async #require(permission: Permission, entity: string, entityId?: string): Promise<void> {
    try {
      assertCan(this.#staff, permission);
    } catch (error) {
      if (error instanceof AccessDenied) await this.#audit('denied', entity, entityId, undefined, permission);
      throw error;
    }
  }

  async #audit(action: Entities['auditLog']['action'], entity: string, entityId?: string, patientId?: string, detail?: string): Promise<void> {
    const now = this.#now();
    await this.#store.auditLog.insert({
      id: newId(),
      clinicId: this.#staff.clinicId,
      createdAt: now,
      updatedAt: now,
      actor: { kind: 'staff', staffId: this.#staff.staffId },
      action,
      entity,
      entityId,
      patientId,
      detail,
    });
  }

  #summary(patient: Patient): PatientSummary {
    const full = this.allows('patients.view_contact');
    return { id: patient.id, name: full ? patient.name : maskName(patient.name), phone: full ? patient.phone : maskPhone(patient.phone) };
  }

  #readable(message: Message): string | undefined {
    return message.clinical !== true || this.allows('clinical.view') ? message.text : undefined;
  }

  async #allPatients(): Promise<Map<string, Patient>> {
    return new Map((await this.#store.patients.list()).map((patient) => [patient.id, patient]));
  }

  async #doctorsOf(): Promise<Map<string, Set<Doctor['id']>>> {
    const [visits, plans] = await Promise.all([this.#store.appointments.list(), this.#store.carePlans.list()]);
    const doctors = new Map<string, Set<string>>();
    for (const { patientId, doctorId } of [...visits, ...plans]) doctors.set(patientId, (doctors.get(patientId) ?? new Set()).add(doctorId));
    return doctors;
  }

  /** Doctors see their own patients. Everyone else with access sees the whole clinic. */
  async #visiblePatients(): Promise<Map<string, Patient>> {
    const [patients, doctors] = await Promise.all([this.#allPatients(), this.#doctorsOf()]);
    return new Map([...patients].filter(([id, patient]) => canSeePatient(this.#staff, patient, [...(doctors.get(id) ?? [])])));
  }

  /** A patient who has no doctor yet can be answered by any doctor. Otherwise nobody would see the question. */
  async #clinicalPatients(): Promise<Map<string, Patient>> {
    const [patients, visible, doctors] = await Promise.all([this.#allPatients(), this.#visiblePatients(), this.#doctorsOf()]);
    return new Map([...patients].filter(([id]) => visible.has(id) || !doctors.has(id)));
  }

  async #openConversation(conversationId: string): Promise<{ conversation: Conversation; patient: Patient }> {
    const conversation = await this.#store.conversations.get(conversationId);
    const patient = conversation && (await this.#visiblePatients()).get(conversation.patientId);
    if (!conversation || !patient) {
      await this.#audit('denied', 'conversations', conversationId);
      throw new Error('This conversation does not exist or is not yours to see');
    }
    return { conversation, patient };
  }

  async #queue(queue: Handoff['queue'], permission: Permission): Promise<QueueItem[]> {
    await this.#require(permission, 'handoffs');
    const [handoffs, patients] = await Promise.all([
      this.#store.handoffs.list({ where: { queue, status: 'open' } }),
      queue === 'clinical' ? this.#clinicalPatients() : this.#visiblePatients(),
    ]);
    const items = await Promise.all(
      handoffs.map(async (handoff) => {
        const patient = patients.get(handoff.patientId);
        if (!patient) return undefined;
        const message = handoff.messageId === undefined ? undefined : await this.#store.messages.get(handoff.messageId);
        return {
          id: handoff.id,
          conversationId: handoff.conversationId,
          patient: this.#summary(patient),
          text: message && this.#readable(message),
          topics: handoff.topics,
          blockedReason: handoff.blockedReason,
          at: handoff.createdAt,
        };
      }),
    );
    await this.#audit('view', 'handoffs', undefined, undefined, queue);
    return items.filter((item) => item !== undefined);
  }

  async #openClinical(handoffId: string): Promise<Handoff> {
    const handoff = await this.#store.handoffs.get(handoffId);
    if (handoff?.queue !== 'clinical' || handoff.status !== 'open' || !(await this.#clinicalPatients()).has(handoff.patientId)) {
      throw new Error('This question has already been handled or is not yours to see');
    }
    return handoff;
  }

  async #finish(handoff: Handoff, status: 'answered' | 'closed', action: 'message' | 'update'): Promise<void> {
    await this.#store.handoffs.update(handoff.id, { status, handledBy: this.#staff.staffId, updatedAt: this.#now() });
    await this.#settle(handoff.conversationId);
    await this.#audit(action, 'handoffs', handoff.id, handoff.patientId, status);
  }

  async #closeHandoffs(conversationId: string, queue: Handoff['queue']): Promise<void> {
    for (const handoff of await this.#store.handoffs.list({ where: { conversationId, queue, status: 'open' } })) {
      await this.#store.handoffs.update(handoff.id, { status: 'answered', handledBy: this.#staff.staffId, updatedAt: this.#now() });
    }
    await this.#settle(conversationId);
  }

  /** A conversation stops asking for staff once nothing in it is waiting. */
  async #settle(conversationId: string): Promise<void> {
    const [conversation, handoffs, approvals] = await Promise.all([
      this.#store.conversations.get(conversationId),
      this.#store.handoffs.list({ where: { conversationId, status: 'open' } }),
      this.#store.approvals.list({ where: { conversationId, status: 'pending' } }),
    ]);
    if (conversation?.status === 'needs_staff' && handoffs.length + approvals.length === 0) {
      await this.#store.conversations.update(conversationId, { status: 'open', updatedAt: this.#now() });
    }
  }

  #mayDecide(approval: Approval): boolean {
    const isDiscount = approval.violations.some((violation) => violation.policy === 'discount_needs_staff');
    return this.allows('approvals.decide') && (!isDiscount || this.allows('discounts.approve'));
  }

  async #pendingApproval(approvalId: string): Promise<Approval> {
    await this.#require('approvals.decide', 'approvals', approvalId);
    const approval = await this.#store.approvals.get(approvalId);
    if (approval?.status !== 'pending') throw new Error('This draft has already been handled');
    if (!this.#mayDecide(approval)) await this.#deny(approvalId);
    return approval;
  }

  async #deny(approvalId: string): Promise<never> {
    await this.#audit('denied', 'approvals', approvalId, undefined, 'discounts.approve');
    throw new AccessDenied('discounts.approve');
  }
}
