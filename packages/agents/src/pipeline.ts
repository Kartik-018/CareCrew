import type { ChannelAdapter } from '@carecrew/channels';
import {
  ageOn,
  EventBus,
  JobQueue,
  newId,
  type AgentId,
  type Clinic,
  type Clock,
  type Conversation,
  type EmergencyAlert,
  type Handoff,
  type Job,
  type Message,
  type Patient,
} from '@carecrew/core';
import { checkOutgoing, emergencyReply, screenMessage, triageMessage, type OutgoingMessage, type PolicyId, type Verdict } from '@carecrew/safety';
import { maskText } from '@carecrew/security';
import { ConflictError, type ClinicStore, type Store } from '@carecrew/store';
import { specialists, type AgentResult } from './specialists';
import { ToolRunner } from './tools';
import { understand, type Understanding } from './understand';
import { detectLanguage, formatTime, wording } from './wording';

export interface IncomingMessage {
  clinicId: string;
  from: string;
  text: string;
  /** The channel's id for this message, so a repeated delivery is ignored. */
  externalId: string;
  profileName?: string;
}

export type PipelineEvents = {
  emergency: EmergencyAlert;
  handoff: Handoff;
  message: Message;
  deadJob: Job;
};

interface Thread {
  clinic: Clinic;
  store: ClinicStore;
  patient: Patient;
  conversation: Conversation;
}

interface RunLog {
  agent: AgentId;
  trigger: string;
  input: string;
  output?: string;
  decision: string;
  tools?: ToolRunner['calls'];
  violations?: Verdict['violations'];
}

/** Names of WhatsApp templates used when the patient has not written in the last 24 hours. */
const REMINDER_TEMPLATE = 'appointment_reminder';
/** Reasons that mean the patient must not be contacted at all, so staff are not asked to follow up. */
const NO_CONTACT: readonly PolicyId[] = ['opted_out', 'no_consent', 'guardian_consent'];

/** Takes each message through Safety, triage, one specialist and the Supervisor. */
export class Pipeline {
  readonly events: EventBus<PipelineEvents>;
  readonly queue: JobQueue;
  readonly #store: Store;
  readonly #clock: Clock;
  readonly #channel: ChannelAdapter;

  constructor(options: { store: Store; clock: Clock; channel: ChannelAdapter; onError: (error: unknown) => void }) {
    this.#store = options.store;
    this.#clock = options.clock;
    this.#channel = options.channel;
    this.events = new EventBus<PipelineEvents>(options.onError);
    this.queue = new JobQueue(
      options.store.jobs,
      options.clock,
      { appointment_reminder: (job) => this.#sendReminder(job) },
      (job) => void this.events.emit('deadJob', job),
    );
  }

  async receive(incoming: IncomingMessage): Promise<void> {
    const thread = await this.#openThread(incoming);
    const message = await this.#saveIncoming(thread, incoming);
    if (!message) return;

    // Safety always runs first, on the raw text, for every patient in every state.
    const screen = screenMessage(incoming.text);
    if (screen.level !== 'none') {
      await this.#raiseAlert(thread, message, screen.level, screen.categories);
      if (screen.level === 'emergency') return;
    } else {
      await this.#log(thread, { agent: 'safety', trigger: 'message', input: incoming.text, decision: 'clear' });
    }

    const known = await this.#knownNames(thread);
    const doctors = (await thread.store.doctors.list()).filter((doctor) => doctor.active);
    const understanding = understand(incoming.text, this.#clock.now(), doctors);
    const triage = triageMessage(incoming.text, known);

    if (understanding.intent === 'stop' && triage.route === 'automatic') return this.#stop(thread, message);
    if (thread.patient.optedOutAt) {
      if (!/^\s*start\s*$/i.test(incoming.text)) return this.#handOff(thread, message, 'front_desk', triage, false);
      thread.patient = await thread.store.patients.update(thread.patient.id, { optedOutAt: undefined, updatedAt: this.#now() });
      await this.#recordCareConsent(thread, incoming.text);
    }
    if (thread.conversation.agentsPausedAt) return this.#handOff(thread, message, 'front_desk', triage, false);

    if (triage.route === 'clinical') {
      await this.#handOff(thread, message, 'clinical', triage, true);
      if (!triage.administrative || understanding.intent !== 'book') return;
    } else if (triage.route === 'person') {
      return this.#handOff(thread, message, 'front_desk', triage, true);
    }
    const answered = await this.#runSpecialist(thread, message, understanding);
    if (!answered && triage.route !== 'clinical') await this.#handOff(thread, message, 'front_desk', triage, true);
  }

  /** Sends a reply typed by staff, exactly as written. */
  async sendStaffReply(clinicId: string, conversationId: string, staffId: string, text: string, clinical = false): Promise<Verdict> {
    const thread = await this.#threadById(clinicId, conversationId);
    return this.#checkAndSend(thread, { kind: 'staff', staffId }, { text, source: 'staff', purpose: 'care', format: 'free_form' }, { trigger: 'staff', input: '', clinical });
  }

  /** Sends a draft from the approval inbox. The other rules, such as opt-out, are checked again now. */
  async approve(clinicId: string, approvalId: string, staffId: string, editedText?: string): Promise<Verdict> {
    const store = this.#store.forClinic(clinicId);
    const approval = await store.approvals.get(approvalId);
    if (approval?.status !== 'pending') throw new Error('This draft has already been handled');
    const thread = await this.#threadById(clinicId, approval.conversationId);
    const verdict = await this.#checkAndSend(
      thread,
      { kind: 'staff', staffId },
      { text: editedText ?? approval.draft, source: 'staff', purpose: approval.purpose, format: 'free_form' },
    );
    if (verdict.decision === 'send') {
      await store.approvals.update(approvalId, { status: editedText === undefined ? 'approved' : 'edited', decidedBy: staffId, updatedAt: this.#now() });
    }
    return verdict;
  }

  #now(): string {
    return this.#clock.now().toISOString();
  }

  #stamp(clinicId: string): { id: string; clinicId: string; createdAt: string; updatedAt: string } {
    const now = this.#now();
    return { id: newId(), clinicId, createdAt: now, updatedAt: now };
  }

  async #openThread({ clinicId, from, text, profileName }: IncomingMessage): Promise<Thread> {
    const store = this.#store.forClinic(clinicId);
    const [clinic] = await store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    let [patient] = await store.patients.list({ where: { phone: from }, limit: 1 });
    if (!patient) {
      patient = await store.patients.insert({ ...this.#stamp(clinicId), name: profileName?.trim() || 'New patient', phone: from, language: detectLanguage(text, 'en') });
      await store.consents.insert({
        ...this.#stamp(clinicId),
        patientId: patient.id,
        purpose: 'care',
        granted: true,
        channel: 'whatsapp',
        text: clinic.consentTexts.care,
        recordedAt: this.#now(),
      });
    }
    const language = detectLanguage(text, patient.language);
    if (language !== patient.language) patient = await store.patients.update(patient.id, { language, updatedAt: this.#now() });
    const [existing] = await store.conversations.list({ where: { patientId: patient.id }, limit: 1 });
    const conversation = existing ?? (await store.conversations.insert({ ...this.#stamp(clinicId), patientId: patient.id, status: 'new' }));
    return { clinic, store, patient, conversation };
  }

  async #threadById(clinicId: string, conversationId: string): Promise<Thread> {
    const store = this.#store.forClinic(clinicId);
    const [clinic] = await store.clinics.list({ limit: 1 });
    const conversation = await store.conversations.get(conversationId);
    const patient = conversation && (await store.patients.get(conversation.patientId));
    if (!clinic || !conversation || !patient) throw new Error('This conversation does not exist');
    return { clinic, store, patient, conversation };
  }

  async #saveIncoming(thread: Thread, incoming: IncomingMessage): Promise<Message | undefined> {
    const now = this.#now();
    try {
      const message = await thread.store.messages.insert({
        ...this.#stamp(incoming.clinicId),
        conversationId: thread.conversation.id,
        patientId: thread.patient.id,
        direction: 'inbound',
        author: { kind: 'patient' },
        text: incoming.text,
        status: 'received',
        sentAt: now,
        externalId: incoming.externalId,
      });
      await this.#updateConversation(thread, { lastInboundAt: now });
      await this.events.emit('message', message);
      return message;
    } catch (error) {
      if (error instanceof ConflictError) return undefined;
      throw error;
    }
  }

  async #recordCareConsent(thread: Thread, text: string): Promise<void> {
    const { store, patient } = thread;
    await store.consents.insert({ ...this.#stamp(patient.clinicId), patientId: patient.id, purpose: 'care', granted: true, channel: 'whatsapp', text, recordedAt: this.#now() });
  }

  async #updateConversation(thread: Thread, changes: Partial<Conversation>): Promise<void> {
    thread.conversation = await thread.store.conversations.update(thread.conversation.id, { ...changes, updatedAt: this.#now() });
  }

  async #knownNames({ store, clinic, patient }: Thread): Promise<string[]> {
    const [doctors, knowledge] = await Promise.all([store.doctors.list(), store.knowledge.list()]);
    return [clinic.name, patient.name, ...doctors.map((doctor) => doctor.name), ...knowledge.filter((entry) => entry.kind === 'insurance').map((entry) => entry.title)];
  }

  async #raiseAlert(thread: Thread, message: Message, level: 'emergency' | 'gentle', categories: ReturnType<typeof screenMessage>['categories']): Promise<void> {
    const { store, patient, clinic } = thread;
    let reply: string | undefined;
    await store.messages.update(message.id, { clinical: true });
    if (level === 'emergency') {
      // The guidance goes out before anything else is saved. If sending fails, staff are still alerted.
      reply = emergencyReply({ categories, language: patient.language, clinicNumbers: clinic.emergencyNumbers });
      try {
        await this.#deliver(thread, { kind: 'agent', agent: 'safety' }, reply);
      } catch {
        await this.#log(thread, { agent: 'safety', trigger: 'message', input: message.text, output: reply, decision: 'guidance_not_delivered' });
      }
      await this.#updateConversation(thread, { status: 'emergency', agentsPausedAt: this.#now(), pending: undefined });
    }
    const alert = await store.emergencyAlerts.insert({
      ...this.#stamp(patient.clinicId),
      conversationId: thread.conversation.id,
      patientId: patient.id,
      messageId: message.id,
      level,
      categories,
      status: 'active',
    });
    await this.events.emit('emergency', alert);
    await this.#log(thread, { agent: 'safety', trigger: 'message', input: message.text, output: reply, decision: level });
  }

  async #handOff(thread: Thread, message: Message, queue: Handoff['queue'], triage: ReturnType<typeof triageMessage>, acknowledge: boolean): Promise<void> {
    if (queue === 'clinical') await thread.store.messages.update(message.id, { clinical: true });
    const handoff = await thread.store.handoffs.insert({
      ...this.#stamp(thread.patient.clinicId),
      conversationId: thread.conversation.id,
      patientId: thread.patient.id,
      messageId: message.id,
      queue,
      topics: triage.topics,
      unexplainedWords: triage.unexplained,
      status: 'open',
    });
    if (thread.conversation.status !== 'emergency') await this.#updateConversation(thread, { status: 'needs_staff' });
    await this.events.emit('handoff', handoff);
    await this.#log(thread, { agent: 'front_desk', trigger: 'message', input: message.text, decision: `to_${queue}` });
    if (!acknowledge) return;
    const text = wording[queue === 'clinical' ? 'sharedWithDoctor' : 'sharedWithStaff'][thread.patient.language]();
    await this.#checkAndSend(thread, { kind: 'agent', agent: 'front_desk' }, { text, source: 'template', purpose: 'care', format: 'free_form' });
  }

  async #stop(thread: Thread, message: Message): Promise<void> {
    const { store, patient } = thread;
    // One confirmation is sent, then the opt-out blocks everything else.
    const text = wording.stopped[patient.language]();
    await this.#checkAndSend(thread, { kind: 'agent', agent: 'front_desk' }, { text, source: 'template', purpose: 'care', format: 'free_form' });
    thread.patient = await store.patients.update(patient.id, { optedOutAt: this.#now(), updatedAt: this.#now() });
    for (const purpose of ['care', 'marketing'] as const) {
      await store.consents.insert({ ...this.#stamp(patient.clinicId), patientId: patient.id, purpose, granted: false, channel: 'whatsapp', text: message.text, recordedAt: this.#now() });
    }
    await this.#updateConversation(thread, { pending: undefined });
    await this.#log(thread, { agent: 'front_desk', trigger: 'message', input: message.text, output: text, decision: 'opted_out' });
  }

  async #runSpecialist(thread: Thread, message: Message, understanding: Understanding): Promise<boolean> {
    const { store, patient, conversation } = thread;
    const waiting = conversation.pending !== undefined && (understanding.choice !== undefined || understanding.window?.exact === true || understanding.intent === 'yes');
    const specialist = specialists.find((item) => (waiting ? item.id === 'scheduler' : understanding.intent !== undefined && item.intents.includes(understanding.intent)));
    if (!specialist) return false;
    const [setting] = await store.agentSettings.list({ where: { agent: specialist.id }, limit: 1 });
    if (setting?.enabled === false) return false;

    const tools = new ToolRunner(specialist.id, { clinicId: patient.clinicId, patientId: patient.id, store, clock: this.#clock, queue: this.queue });
    let result: AgentResult | undefined;
    try {
      result = await specialist.handle({
        understanding,
        language: patient.language,
        now: this.#clock.now(),
        doctors: (await store.doctors.list()).filter((doctor) => doctor.active),
        pending: conversation.pending,
        tools,
      });
    } catch (error) {
      await this.#log(thread, { agent: specialist.id, trigger: 'message', input: message.text, decision: `failed: ${error instanceof Error ? error.name : 'unknown'}`, tools: tools.calls });
      return false;
    }
    if (!result) return false;
    await this.#updateConversation(thread, { pending: result.pending, ...(result.status ? { status: result.status } : conversation.status === 'new' ? { status: 'open' } : {}) });
    await this.#checkAndSend(
      thread,
      { kind: 'agent', agent: specialist.id },
      { text: result.reply, source: 'template', purpose: 'care', format: 'free_form' },
      { trigger: 'message', input: message.text, tools: tools.calls, draftOnly: setting?.autonomy === 'draft_only' },
    );
    return true;
  }

  async #sendReminder(job: Job): Promise<void> {
    const appointmentId = String(job.payload['appointmentId']);
    const store = this.#store.forClinic(job.clinicId);
    const appointment = await store.appointments.get(appointmentId);
    if (appointment?.status !== 'booked' || appointment.startsAt <= this.#now()) return;
    const [conversation] = await store.conversations.list({ where: { patientId: appointment.patientId }, limit: 1 });
    const doctor = await store.doctors.get(appointment.doctorId);
    if (!conversation || !doctor) return;
    const thread = await this.#threadById(job.clinicId, conversation.id);
    if (conversation.agentsPausedAt) return;
    const { language } = thread.patient;
    const text = wording.reminder[language](doctor.name, formatTime(appointment.startsAt, language), String(appointment.token));
    const inWindow = conversation.lastInboundAt !== undefined && this.#clock.now().getTime() - Date.parse(conversation.lastInboundAt) < 24 * 3_600_000;
    await this.#checkAndSend(
      thread,
      { kind: 'agent', agent: 'scheduler' },
      { text, source: 'template', purpose: 'care', format: inWindow ? 'free_form' : 'whatsapp_template' },
      { trigger: 'appointment_reminder', input: '', templateName: REMINDER_TEMPLATE },
    );
  }

  /** The Supervisor step. No agent or staff message can reach the channel without passing through here. */
  async #checkAndSend(
    thread: Thread,
    author: Message['author'],
    outgoing: OutgoingMessage,
    run: { trigger: string; input: string; tools?: ToolRunner['calls']; draftOnly?: boolean; templateName?: string; clinical?: boolean } = { trigger: 'message', input: '' },
  ): Promise<Verdict> {
    const { store, patient, conversation } = thread;
    const now = this.#clock.now();
    const consents = await store.consents.list({ where: { patientId: patient.id }, orderBy: 'recordedAt', descending: true });
    /** The latest answer counts. If a yes and a no have the same time, the no wins. */
    const agreed = (purpose: 'care' | 'marketing' | 'guardian') => {
      const answers = consents.filter((consent) => consent.purpose === purpose);
      const latest = answers.filter((consent) => consent.recordedAt === answers[0]?.recordedAt);
      return latest.length > 0 && latest.every((consent) => consent.granted);
    };
    const [template] = run.templateName ? await store.templates.list({ where: { name: run.templateName, language: patient.language }, limit: 1 }) : [];
    const verdict = checkOutgoing(outgoing, {
      now,
      lastInboundAt: conversation.lastInboundAt === undefined ? undefined : new Date(conversation.lastInboundAt),
      optedOut: patient.optedOutAt !== undefined,
      careConsent: agreed('care'),
      marketingConsent: agreed('marketing'),
      isMinor: patient.dateOfBirth !== undefined && ageOn(patient.dateOfBirth, now) < 18,
      guardianConsent: agreed('guardian'),
      identityVerified: (conversation.identityVerifiedUntil ?? '') > now.toISOString(),
      templateApproved: template?.approval === 'approved',
    });
    const needsPerson = verdict.decision === 'needs_approval' || (verdict.decision === 'send' && run.draftOnly === true);
    if (needsPerson && author.kind === 'agent') {
      await store.approvals.insert({
        ...this.#stamp(patient.clinicId),
        conversationId: conversation.id,
        patientId: patient.id,
        agent: author.agent,
        draft: outgoing.text,
        purpose: outgoing.purpose,
        reason: verdict.violations[0]?.reason ?? 'This agent is set to draft only',
        violations: verdict.violations,
        status: 'pending',
      });
      await this.#updateConversation(thread, { status: 'needs_staff' });
    } else if (verdict.decision === 'send') {
      await this.#deliver(thread, author, outgoing.text, {
        templateName: outgoing.format === 'whatsapp_template' ? run.templateName : undefined,
        templateId: template?.id,
        clinical: run.clinical,
      });
    } else if (author.kind === 'agent' && !verdict.violations.some((violation) => NO_CONTACT.includes(violation.policy))) {
      // A blocked reply must never leave the patient waiting in silence.
      const handoff = await store.handoffs.insert({
        ...this.#stamp(patient.clinicId),
        conversationId: conversation.id,
        patientId: patient.id,
        queue: 'front_desk',
        blockedReason: verdict.violations.map((violation) => violation.reason).join('. '),
        topics: [],
        unexplainedWords: [],
        status: 'open',
      });
      await this.#updateConversation(thread, { status: 'needs_staff' });
      await this.events.emit('handoff', handoff);
    }
    if (author.kind === 'agent') {
      await this.#log(thread, { agent: author.agent, trigger: run.trigger, input: run.input, output: outgoing.text, decision: needsPerson ? 'needs_approval' : verdict.decision, tools: run.tools, violations: verdict.violations });
    }
    return needsPerson && verdict.decision === 'send' ? { ...verdict, decision: 'needs_approval' } : verdict;
  }

  async #deliver(
    thread: Thread,
    author: Message['author'],
    text: string,
    { templateName, templateId, clinical }: { templateName?: string; templateId?: string; clinical?: boolean } = {},
  ): Promise<void> {
    const { patient, conversation, store } = thread;
    const { externalId } = await this.#channel.send({ clinicId: patient.clinicId, to: patient.phone, text, templateName });
    const message = await store.messages.insert({
      ...this.#stamp(patient.clinicId),
      conversationId: conversation.id,
      patientId: patient.id,
      direction: 'outbound',
      author,
      text,
      templateId,
      clinical: clinical === true ? true : undefined,
      status: 'sent',
      sentAt: this.#now(),
      externalId,
    });
    await this.events.emit('message', message);
  }

  async #log(thread: Thread, run: RunLog): Promise<void> {
    const mask = (text: string) => maskText(text, [thread.patient.name]);
    await thread.store.agentRuns.insert({
      ...this.#stamp(thread.patient.clinicId),
      conversationId: thread.conversation.id,
      agent: run.agent,
      trigger: run.trigger,
      input: mask(run.input),
      tools: run.tools ?? [],
      output: run.output === undefined ? undefined : mask(run.output),
      violations: run.violations ?? [],
      decision: run.decision,
      costPaise: 0,
    });
  }
}
