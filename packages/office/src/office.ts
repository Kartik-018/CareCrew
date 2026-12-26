import { DAY_MS, type AgentRun, type Approval, type Conversation, type EmergencyAlert, type Handoff, type Message, type Patient } from '@carecrew/core';
import { wording } from '@carecrew/agents';
import type { Verdict } from '@carecrew/safety';
import { AccessDenied, type Permission } from '@carecrew/security';
import { Desk, LATEST, OfficeProblem, type PatientSummary } from './desk';

export type ConversationFilter = 'all' | 'new' | 'booked' | 'needs_staff' | 'emergency';

export interface ThreadMessage {
  id: string;
  from: 'patient' | 'staff' | 'agent';
  agent?: string;
  /** Missing when this person may not read it. */
  text?: string;
  media?: Message['media'];
  /** How far a message to the patient has come. */
  status: Message['status'];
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

/** Something an agent left for the front desk. Several with the same reason in one conversation count as one. */
export interface Task {
  id: string;
  /** Missing when a message from the patient waits for an answer. */
  reason?: string;
  at: string;
}
const taskOf = ({ id, blockedReason, createdAt }: Handoff): Task => ({ id, reason: blockedReason, at: createdAt });

/** One thing an agent did, ready to be put into words by a screen. */
export interface CrewStep {
  id: string;
  agent: string;
  /** The tools that worked, or the event that started a planned message. */
  actions: string[];
  decision: string;
  reasons: string[];
  at: string;
}

export function crewStep(run: AgentRun): CrewStep {
  return {
    id: run.id,
    agent: run.agent,
    actions: run.trigger === 'message' ? [...new Set(run.tools.filter((tool) => tool.ok).map((tool) => tool.name))] : [run.trigger],
    decision: run.decision.split(':')[0] ?? run.decision,
    reasons: run.violations.map((violation) => violation.reason),
    at: run.createdAt,
  };
}

/** How much is waiting for this person. Only numbers, so looking at them is not a view of patient data. */
export interface Waiting {
  /** Open alerts of any kind. */
  emergencies: number;
  /** Emergencies that nobody has taken yet. */
  urgent: number;
  clinical: number;
  frontDesk: number;
  approvals: number;
}

export interface Metrics {
  /** Seconds. Missing when nobody wrote in the period. */
  medianFirstReply?: number;
  automaticReplies: number;
  bookings: number;
  hoursSavedEstimate: number;
  noShowPercent?: number;
  waitlistFilled: number;
  reportsDelivered: number;
  /** Paid after at least one reminder. */
  collectedPaise: number;
  duePaise: number;
  reviewRequests: number;
  /** Poor ratings that reached the manager instead of a public page. */
  complaintsCaught: number;
  emergencies: number;
  stoppedBySupervisor: number;
}

const METRIC_DAYS = 7;
/** Longer, because a clinic misses only a few visits a week. */
const NO_SHOW_DAYS = 30;
const UNFINISHED: EmergencyAlert['status'][] = ['active', 'acknowledged'];
/** Rough front-desk time per task. Shown as an estimate. */
const MINUTES_PER_REPLY = 2;
const MINUTES_PER_BOOKING = 4;

/** Everything staff can see and do. Each method checks the role and records who did what. */
export class Office extends Desk {
  async waiting(): Promise<Waiting> {
    const [alerts, clinical, frontDesk, approvals] = await Promise.all([
      this.store.emergencyAlerts.list({ oneOf: { status: UNFINISHED } }),
      this.allows('clinical.view') ? this.#openHandoffs('clinical') : [],
      this.allows('conversations.reply') ? this.#openHandoffs('front_desk') : [],
      this.allows('approvals.decide') ? this.store.approvals.list({ where: { status: 'pending' } }) : [],
    ]);
    return {
      emergencies: alerts.length,
      urgent: alerts.filter((alert) => alert.status === 'active' && alert.level === 'emergency').length,
      clinical: clinical.length,
      frontDesk: frontDesk.length,
      approvals: approvals.length,
    };
  }

  /** The latest work of the crew. Roles without access to patients see it without names. */
  async activity(limit = 12): Promise<(CrewStep & { conversationId?: string; patient?: PatientSummary })[]> {
    const runs = await this.store.agentRuns.list({ descending: true, limit: limit * 5 });
    if (!this.allows('patients.view')) return runs.slice(0, limit).map(crewStep);
    const conversations = await this.store.conversations.list({ oneOf: { id: [...new Set(runs.flatMap((run) => run.conversationId ?? []))] } });
    const patients = await this.visiblePatients(conversations.map((conversation) => conversation.patientId));
    await this.audit('view', 'agentRuns');
    return runs
      .flatMap((run) => {
        const patient = patients.get(conversations.find((conversation) => conversation.id === run.conversationId)?.patientId ?? '');
        return patient ? [{ ...crewStep(run), conversationId: run.conversationId, patient: this.summary(patient) }] : [];
      })
      .slice(0, limit);
  }

  /** The chats with the latest news first. */
  async conversations(filter: ConversationFilter = 'all', limit = LATEST): Promise<{ id: string; patient: PatientSummary; status: Conversation['status']; paused: boolean; preview?: string; media?: Message['media']; task?: Task; at: string }[]> {
    await this.require('patients.view', 'conversations');
    const own = this.staff.role === 'doctor' ? [...(await this.ownPatientIds())] : undefined;
    const conversations = await this.store.conversations.list({ where: filter === 'all' ? {} : { status: filter }, oneOf: { patientId: own }, orderBy: 'updatedAt', descending: true, limit });
    const [patients, messages, tasks] = await Promise.all([
      this.visiblePatients(conversations.map((conversation) => conversation.patientId)),
      this.store.messages.list({ oneOf: { conversationId: conversations.map((conversation) => conversation.id) }, orderBy: 'sentAt' }),
      this.#tasks(),
    ]);
    const visible = conversations.flatMap((conversation) => {
      const patient = patients.get(conversation.patientId);
      return patient ? [{ conversation, patient }] : [];
    });
    const latest = new Map(messages.map((message) => [message.conversationId, message]));
    await this.audit('view', 'conversations');
    const rows = visible.map(({ conversation, patient }) => {
      const message = latest.get(conversation.id);
      return {
        id: conversation.id,
        patient: this.summary(patient),
        status: conversation.status,
        paused: conversation.agentsPausedAt !== undefined,
        preview: message && this.readable(message),
        media: message?.media,
        task: tasks.get(conversation.id)?.[0],
        at: message?.sentAt ?? conversation.updatedAt,
      };
    });
    return rows.sort((a, b) => b.at.localeCompare(a.at));
  }

  async thread(conversationId: string): Promise<{ id: string; patient: PatientSummary; status: Conversation['status']; paused: boolean; canReply: boolean; tasks: Task[]; messages: ThreadMessage[]; runs: CrewStep[] }> {
    await this.require('patients.view', 'conversations', conversationId);
    const { conversation, patient } = await this.#openConversation(conversationId);
    const [messages, runs, tasks] = await Promise.all([
      this.store.messages.list({ where: { conversationId }, orderBy: 'sentAt' }),
      this.store.agentRuns.list({ where: { conversationId } }),
      this.#tasks(conversationId),
    ]);
    await this.audit('view', 'conversations', conversationId, patient.id);
    return {
      id: conversation.id,
      patient: this.summary(patient),
      status: conversation.status,
      paused: conversation.agentsPausedAt !== undefined,
      canReply: this.allows('conversations.reply'),
      tasks: tasks.get(conversationId) ?? [],
      messages: messages.map((message) => ({
        id: message.id,
        from: message.author.kind,
        agent: message.author.kind === 'agent' ? message.author.agent : undefined,
        text: this.readable(message),
        media: message.media,
        status: message.status,
        at: message.sentAt,
      })),
      runs: runs.map(crewStep),
    };
  }

  /** Sends a front-desk reply and closes the front-desk items it answers. */
  async reply(conversationId: string, text: string): Promise<Verdict> {
    await this.require('conversations.reply', 'conversations', conversationId);
    const { patient } = await this.#openConversation(conversationId);
    const verdict = await this.pipeline.sendStaffReply(this.staff.clinicId, conversationId, this.staff.staffId, this.textOf(text));
    if (verdict.decision !== 'send') return verdict;
    await this.#closeHandoffs(conversationId, 'front_desk');
    await this.audit('message', 'conversations', conversationId, patient.id);
    return verdict;
  }

  /** For a task that was settled another way, for example with a phone call. */
  async finishTask(handoffId: string): Promise<void> {
    await this.require('conversations.reply', 'handoffs', handoffId);
    const handoff = await this.store.handoffs.get(handoffId);
    if (handoff?.queue !== 'front_desk' || handoff.status !== 'open') throw new OfficeProblem('handled');
    await this.#openConversation(handoff.conversationId);
    const open = await this.store.handoffs.list({ where: { conversationId: handoff.conversationId, queue: 'front_desk', status: 'open' } });
    for (const same of open.filter((item) => item.blockedReason === handoff.blockedReason)) await this.#finish(same, 'closed', 'update');
  }

  async setPaused(conversationId: string, paused: boolean): Promise<void> {
    await this.require('conversations.reply', 'conversations', conversationId);
    const { conversation, patient } = await this.#openConversation(conversationId);
    if (conversation.status === 'emergency') throw new OfficeProblem('close_emergency_first');
    await this.store.conversations.update(conversationId, { agentsPausedAt: paused ? this.now() : undefined, updatedAt: this.now() });
    await this.audit('update', 'conversations', conversationId, patient.id, paused ? 'Paused the agents' : 'Resumed the agents');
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
    await this.require('clinical.reply', 'handoffs', handoffId);
    const handoff = await this.#openClinical(handoffId);
    const verdict = await this.pipeline.sendStaffReply(this.staff.clinicId, handoff.conversationId, this.staff.staffId, this.textOf(text), true);
    if (verdict.decision === 'send') await this.#finish(handoff, 'answered', 'message');
    return verdict;
  }

  /** Asks the patient to come in, in their own language, and marks the question answered. */
  async askToVisit(handoffId: string): Promise<Verdict> {
    await this.require('clinical.reply', 'handoffs', handoffId);
    const { patientId } = await this.#openClinical(handoffId);
    const patient = await this.store.patients.get(patientId);
    return this.answerClinical(handoffId, wording.pleaseVisit[patient?.language ?? 'en']());
  }

  async markHandled(handoffId: string): Promise<void> {
    await this.require('clinical.reply', 'handoffs', handoffId);
    await this.#finish(await this.#openClinical(handoffId), 'closed', 'update');
  }

  async approvals(): Promise<(QueueItem & { agent: string; canDecide: boolean; isRoutine: boolean })[]> {
    await this.require('approvals.decide', 'approvals');
    const pending = await this.store.approvals.list({ where: { status: 'pending' } });
    const patients = await this.patientsWith(pending.map((approval) => approval.patientId));
    await this.audit('view', 'approvals');
    return pending.flatMap((approval) => {
      const patient = patients.get(approval.patientId);
      if (!patient) return [];
      return [
        {
          id: approval.id,
          conversationId: approval.conversationId,
          patient: this.summary(patient),
          text: approval.draft,
          topics: [],
          blockedReason: approval.reason,
          at: approval.createdAt,
          agent: approval.agent,
          canDecide: this.#mayDecide(approval),
          // Held only by the agent's own setting. The Supervisor found nothing wrong with it.
          isRoutine: approval.violations.length === 0,
        },
      ];
    });
  }

  async approve(approvalId: string, editedText?: string): Promise<Verdict> {
    const approval = await this.#pendingApproval(approvalId);
    const edited = editedText === undefined || editedText.trim() === approval.draft ? undefined : this.textOf(editedText);
    const verdict = await this.pipeline.approve(this.staff.clinicId, approvalId, this.staff.staffId, edited);
    if (verdict.decision === 'send') await this.audit('message', 'approvals', approvalId, approval.patientId, edited === undefined ? 'Approved' : 'Approved with changes');
    return verdict;
  }

  /** Sends every draft that only waits because of an agent's setting. Drafts with a warning still need one decision each. */
  async approveRoutine(): Promise<{ sent: number; left: number }> {
    const routine = (await this.approvals()).filter((approval) => approval.isRoutine && approval.canDecide);
    let sent = 0;
    for (const { id } of routine) if ((await this.approve(id)).decision === 'send') sent++;
    return { sent, left: routine.length - sent };
  }

  async reject(approvalId: string, note: string): Promise<void> {
    const approval = await this.#pendingApproval(approvalId);
    await this.store.approvals.update(approvalId, { status: 'rejected', decidedBy: this.staff.staffId, note: this.textOf(note), updatedAt: this.now() });
    await this.audit('update', 'approvals', approvalId, approval.patientId, 'Rejected');
  }

  /** Every open emergency, and the latest closed ones. */
  async emergencies(): Promise<{ id: string; conversationId: string; level: EmergencyAlert['level']; status: EmergencyAlert['status']; categories: string[]; byAi: boolean; patient: PatientSummary; text?: string; closingNote?: string; at: string }[]> {
    await this.require('emergencies.handle', 'emergencyAlerts');
    const [open, closed] = await Promise.all([
      this.store.emergencyAlerts.list({ oneOf: { status: UNFINISHED }, descending: true }),
      this.store.emergencyAlerts.list({ where: { status: 'closed' }, descending: true, limit: LATEST }),
    ]);
    const alerts = [...open, ...closed];
    const [patients, messages] = await Promise.all([
      this.patientsWith(alerts.map((alert) => alert.patientId)),
      this.store.messages.list({ oneOf: { id: alerts.map((alert) => alert.messageId) } }),
    ]);
    await this.audit('view', 'emergencyAlerts');
    return alerts.flatMap((alert) => {
      const patient = patients.get(alert.patientId);
      if (!patient) return [];
      const isOpen = alert.status !== 'closed';
      return [
        {
          id: alert.id,
          conversationId: alert.conversationId,
          level: alert.level,
          status: alert.status,
          categories: alert.categories,
          byAi: alert.raisedBy === 'ai',
          // Whoever is there must be able to call the patient, so an open emergency shows full details to every role.
          patient: isOpen ? { id: patient.id, name: patient.name, phone: patient.phone } : this.summary(patient),
          text: isOpen || this.allows('clinical.view') ? messages.find((message) => message.id === alert.messageId)?.text : undefined,
          closingNote: alert.closingNote,
          at: alert.createdAt,
        },
      ];
    });
  }

  async acknowledgeEmergency(alertId: string): Promise<void> {
    await this.require('emergencies.handle', 'emergencyAlerts', alertId);
    const alert = await this.store.emergencyAlerts.get(alertId);
    if (alert?.status !== 'active') return;
    await this.store.emergencyAlerts.update(alertId, { status: 'acknowledged', acknowledgedBy: this.staff.staffId, acknowledgedAt: this.now(), updatedAt: this.now() });
    await this.audit('update', 'emergencyAlerts', alertId, alert.patientId, 'Acknowledged');
  }

  /** Closes an alert with a note. The agents resume only when no other emergency is open for this patient. */
  async closeEmergency(alertId: string, note: string): Promise<void> {
    await this.require('emergencies.handle', 'emergencyAlerts', alertId);
    const alert = await this.store.emergencyAlerts.get(alertId);
    if (!alert || alert.status === 'closed') return;
    await this.store.emergencyAlerts.update(alertId, { status: 'closed', closedBy: this.staff.staffId, closingNote: this.textOf(note), updatedAt: this.now() });
    const others = await this.store.emergencyAlerts.list({ where: { conversationId: alert.conversationId, level: 'emergency' } });
    if (alert.level === 'emergency' && others.every((other) => other.status === 'closed')) {
      await this.store.conversations.update(alert.conversationId, { status: 'open', agentsPausedAt: undefined, updatedAt: this.now() });
    }
    await this.audit('update', 'emergencyAlerts', alertId, alert.patientId, 'Closed');
  }

  /** Counts only. Nothing here identifies a patient. */
  async metrics(): Promise<Metrics> {
    await this.require('metrics.view', 'metrics');
    const daysAgo = (days: number) => new Date(this.clock.now().getTime() - days * DAY_MS).toISOString();
    const since = daysAgo(METRIC_DAYS);
    const [messages, runs, finished, due, paid, reports, reviews, complaints, waitlist, alerts] = await Promise.all([
      this.store.messages.list({ from: { sentAt: since }, orderBy: 'sentAt' }),
      this.store.agentRuns.list({ from: { createdAt: since } }),
      this.store.appointments.list({ oneOf: { status: ['completed', 'no_show'] }, from: { startsAt: daysAgo(NO_SHOW_DAYS) } }),
      this.store.invoices.list({ where: { status: 'due' } }),
      this.store.invoices.list({ where: { status: 'paid' }, from: { paidAt: since } }),
      this.store.reports.list({ from: { sharedAt: since } }),
      this.store.feedback.list({ from: { reviewRequestedAt: since } }),
      this.store.feedback.list({ from: { escalatedAt: since } }),
      this.store.waitlist.list({ where: { status: 'booked' }, from: { updatedAt: since } }),
      this.store.emergencyAlerts.list({ where: { level: 'emergency' }, from: { createdAt: since } }),
    ]);
    const sum = (bills: typeof due) => bills.reduce((total, bill) => total + bill.amountPaise, 0);
    const waits: number[] = [];
    const waitingSince = new Map<string, string>();
    for (const message of messages) {
      const start = waitingSince.get(message.conversationId);
      if (message.direction === 'inbound') {
        if (start === undefined) waitingSince.set(message.conversationId, message.sentAt);
      } else if (start !== undefined) {
        waits.push((Date.parse(message.sentAt) - Date.parse(start)) / 1000);
        waitingSince.delete(message.conversationId);
      }
    }
    waits.sort((a, b) => a - b);
    const automaticReplies = runs.filter((run) => run.decision === 'send').length;
    const bookings = runs.filter((run) => run.tools.some((tool) => tool.name === 'bookAppointment' && tool.ok)).length;
    return {
      medianFirstReply: waits[Math.floor(waits.length / 2)],
      automaticReplies,
      bookings,
      hoursSavedEstimate: Math.round(((automaticReplies * MINUTES_PER_REPLY + bookings * MINUTES_PER_BOOKING) / 60) * 10) / 10,
      noShowPercent: finished.length === 0 ? undefined : Math.round((finished.filter((visit) => visit.status === 'no_show').length / finished.length) * 100),
      waitlistFilled: waitlist.length,
      reportsDelivered: reports.length,
      collectedPaise: sum(paid.filter((bill) => (bill.remindersSent ?? 0) > 0)),
      duePaise: sum(due),
      reviewRequests: reviews.length,
      complaintsCaught: complaints.length,
      emergencies: alerts.length,
      stoppedBySupervisor: runs.filter((run) => run.decision === 'block').length,
    };
  }

  /** A patient who has no doctor yet can be answered by any doctor. Otherwise nobody would see the question. */
  async #clinicalPatients(ids: readonly string[]): Promise<Map<string, Patient>> {
    const theirs = { oneOf: { patientId: ids } };
    const [patients, visible, visits, plans] = await Promise.all([this.patientsWith(ids), this.visiblePatients(ids), this.store.appointments.list(theirs), this.store.carePlans.list(theirs)]);
    const haveDoctor = new Set([...visits, ...plans].map((record) => record.patientId));
    return new Map([...patients].filter(([id]) => visible.has(id) || !haveDoctor.has(id)));
  }

  async #openConversation(conversationId: string): Promise<{ conversation: Conversation; patient: Patient }> {
    const conversation = await this.store.conversations.get(conversationId);
    const patient = conversation && (await this.visiblePatients([conversation.patientId])).get(conversation.patientId);
    if (!conversation || !patient) {
      await this.audit('denied', 'conversations', conversationId);
      throw new OfficeProblem('not_yours');
    }
    return { conversation, patient };
  }

  async #openHandoffs(queue: Handoff['queue']): Promise<{ handoff: Handoff; patient: Patient }[]> {
    const handoffs = await this.store.handoffs.list({ where: { queue, status: 'open' } });
    const ids = handoffs.map((handoff) => handoff.patientId);
    const patients = queue === 'clinical' ? await this.#clinicalPatients(ids) : await this.visiblePatients(ids);
    return handoffs.flatMap((handoff) => {
      const patient = patients.get(handoff.patientId);
      return patient ? [{ handoff, patient }] : [];
    });
  }

  /** Open front-desk tasks by conversation, newest first. Only for people who can answer them. */
  async #tasks(conversationId?: string): Promise<Map<string, Task[]>> {
    const tasks = new Map<string, Task[]>();
    if (!this.allows('conversations.reply')) return tasks;
    for (const handoff of await this.store.handoffs.list({ where: { queue: 'front_desk', status: 'open', ...(conversationId !== undefined && { conversationId }) }, descending: true })) {
      const known = tasks.get(handoff.conversationId) ?? [];
      if (!known.some((task) => task.reason === handoff.blockedReason)) tasks.set(handoff.conversationId, [...known, taskOf(handoff)]);
    }
    return tasks;
  }

  async #queue(queue: Handoff['queue'], permission: Permission): Promise<QueueItem[]> {
    await this.require(permission, 'handoffs');
    const items = await Promise.all(
      (await this.#openHandoffs(queue)).map(async ({ handoff, patient }) => {
        const message = handoff.messageId === undefined ? undefined : await this.store.messages.get(handoff.messageId);
        return {
          id: handoff.id,
          conversationId: handoff.conversationId,
          patient: this.summary(patient),
          text: message && this.readable(message),
          topics: handoff.topics,
          blockedReason: handoff.blockedReason,
          at: handoff.createdAt,
        };
      }),
    );
    await this.audit('view', 'handoffs', undefined, undefined, queue);
    return items;
  }

  async #openClinical(handoffId: string): Promise<Handoff> {
    const handoff = await this.store.handoffs.get(handoffId);
    if (handoff?.queue !== 'clinical' || handoff.status !== 'open' || !(await this.#clinicalPatients([handoff.patientId])).has(handoff.patientId)) {
      throw new OfficeProblem('handled');
    }
    return handoff;
  }

  async #finish(handoff: Handoff, status: 'answered' | 'closed', action: 'message' | 'update'): Promise<void> {
    await this.store.handoffs.update(handoff.id, { status, handledBy: this.staff.staffId, updatedAt: this.now() });
    await this.#settle(handoff.conversationId);
    await this.audit(action, 'handoffs', handoff.id, handoff.patientId, status);
  }

  async #closeHandoffs(conversationId: string, queue: Handoff['queue']): Promise<void> {
    for (const handoff of await this.store.handoffs.list({ where: { conversationId, queue, status: 'open' } })) {
      await this.store.handoffs.update(handoff.id, { status: 'answered', handledBy: this.staff.staffId, updatedAt: this.now() });
    }
    await this.#settle(conversationId);
  }

  /** A conversation stops asking for staff once nothing in it is waiting. */
  async #settle(conversationId: string): Promise<void> {
    const [conversation, handoffs, approvals] = await Promise.all([
      this.store.conversations.get(conversationId),
      this.store.handoffs.list({ where: { conversationId, status: 'open' } }),
      this.store.approvals.list({ where: { conversationId, status: 'pending' } }),
    ]);
    if (conversation?.status === 'needs_staff' && handoffs.length + approvals.length === 0) {
      await this.store.conversations.update(conversationId, { status: 'open', updatedAt: this.now() });
    }
  }

  #mayDecide(approval: Approval): boolean {
    const isDiscount = approval.violations.some((violation) => violation.policy === 'discount_needs_staff');
    return this.allows('approvals.decide') && (!isDiscount || this.allows('discounts.approve'));
  }

  async #pendingApproval(approvalId: string): Promise<Approval> {
    await this.require('approvals.decide', 'approvals', approvalId);
    const approval = await this.store.approvals.get(approvalId);
    if (approval?.status !== 'pending') throw new OfficeProblem('handled');
    if (!this.#mayDecide(approval)) await this.#deny(approvalId);
    return approval;
  }

  async #deny(approvalId: string): Promise<never> {
    await this.audit('denied', 'approvals', approvalId, undefined, 'discounts.approve');
    throw new AccessDenied('discounts.approve');
  }
}
