import { EventBus, JobQueue, MINUTE_MS, newId, type Conversation, type Handoff, type Message } from '@carecrew/core';
import { emergencyReply, screenMessage, triageMessage, type Triage, type Verdict } from '@carecrew/safety';
import { ageOn } from '@carecrew/core';
import { ConflictError } from '@carecrew/store';
import { readAnswer, type Answer } from './answers';
import { Outbox } from './outbox';
import { Outreach } from './outreach';
import { readMessage, type Reading } from './reading';
import type { PipelineEvents, Services, Thread } from './services';
import { mayAnswer } from './settings';
import { agentFor, ownerOf, type AgentResult, type Specialist } from './specialists';
import { askGuardian } from './specialists/pre-visit';
import { CLINICAL_COMMENT } from './specialists/feedback';
import { ToolRunner } from './tools';
import { understand, type Intent, type Understanding } from './understand';
import { detectLanguage, wording } from './wording';

export interface IncomingMessage {
  clinicId: string;
  from: string;
  text: string;
  /** The channel's id for this message, so a repeated delivery is ignored. */
  externalId: string;
  profileName?: string;
}

/** An agent can pass a request on once, such as from the consent step to booking. */
const MAX_AGENTS_PER_MESSAGE = 2;
/** Earlier messages the AI sees, so it can understand one that only makes sense together with the last. */
const EARLIER_MESSAGES = 3;
const EARLIER_MS = 30 * MINUTE_MS;
const URGENCY = { none: 0, gentle: 1, emergency: 2 } as const;
/** Replies to these are friendly already. */
const FRIENDLY_REPLIES: readonly (Intent | undefined)[] = ['greeting', 'thanks', 'yes', 'no'];

interface SpecialistOptions {
  answer?: Answer;
  /** Does the work without replying. */
  quiet?: boolean;
  opening?: string;
}

/** Takes each message through Safety, triage, one specialist and the Supervisor. */
export class Pipeline {
  readonly events: EventBus<PipelineEvents>;
  readonly queue: JobQueue;
  /** Messages the clinic starts, such as reminders. */
  readonly outreach: Outreach;
  readonly #services: Services;
  readonly #outbox: Outbox;
  /** The last message being answered in each conversation, so replies go out in order. */
  readonly #turns = new Map<string, Promise<void>>();

  constructor(services: Services) {
    this.#services = services;
    this.events = new EventBus<PipelineEvents>(services.onError);
    this.queue = new JobQueue(services.store.jobs, services.clock, Outreach.handlers(() => this.outreach), (job) => void this.events.emit('deadJob', job));
    this.#outbox = new Outbox(services, this.events);
    this.outreach = new Outreach(services, this.#outbox, this.queue);
  }

  async receive(incoming: IncomingMessage): Promise<void> {
    const thread = await this.#openThread(incoming);
    const message = await this.#saveIncoming(thread, incoming);
    if (!message) return;

    // Safety always runs first, on the raw text, for every patient in every state.
    const screen = screenMessage(incoming.text);
    if (screen.level !== 'none') {
      await this.#raiseAlert(thread, message, screen.level, screen.categories, 'rules');
      if (screen.level === 'emergency') return;
    } else {
      await this.#outbox.log(thread, { agent: 'safety', trigger: 'message', input: incoming.text, decision: 'clear' });
    }

    // The second opinion raises its own alert, so an emergency never waits for an earlier message to be answered.
    const opinion = this.#secondOpinion(thread, message, screen.level);
    opinion.catch(() => undefined);
    await this.#inTurn(thread.conversation.id, async () => {
      const reading = await opinion;
      if (reading?.level === 'emergency') return;
      // Time has passed, so staff may have taken over or another message may have been an emergency.
      thread.conversation = (await thread.store.conversations.get(thread.conversation.id)) ?? thread.conversation;
      thread.patient = (await thread.store.patients.get(thread.patient.id)) ?? thread.patient;
      await this.#answer(thread, message, reading);
    });
  }

  async #inTurn(conversationId: string, work: () => Promise<void>): Promise<void> {
    const turn = (this.#turns.get(conversationId) ?? Promise.resolve()).then(work);
    const settled = turn.catch(() => undefined);
    this.#turns.set(conversationId, settled);
    try {
      await turn;
    } finally {
      if (this.#turns.get(conversationId) === settled) this.#turns.delete(conversationId);
    }
  }

  /** Asks the AI to read the message too. It can raise the level the rules found, and never lowers it. */
  async #secondOpinion(thread: Thread, message: Message, level: keyof typeof URGENCY): Promise<Reading | undefined> {
    const { store, patient, conversation } = thread;
    const recent = await store.messages.list({ where: { conversationId: conversation.id, direction: 'inbound' }, orderBy: 'sentAt', descending: true, limit: EARLIER_MESSAGES + 1 });
    const since = new Date(this.#services.clock.now().getTime() - EARLIER_MS).toISOString();
    const earlier = recent.filter((item) => item.id !== message.id && item.sentAt >= since).slice(0, EARLIER_MESSAGES).reverse().map((item) => item.text);
    const result = await readMessage(this.#services.llm, { text: message.text, earlier, language: patient.language, patient, pending: conversation.pending });
    const run = { agent: 'safety', trigger: 'message', input: message.text, costPaise: result.costPaise } as const;
    if ('failure' in result) {
      if (result.failure !== 'off') await this.#outbox.log(thread, { ...run, decision: `second_opinion_missing: ${result.failure}` });
      return undefined;
    }
    const { reading } = result;
    const raised = reading.level !== 'none' && URGENCY[reading.level] > URGENCY[level] ? reading.level : undefined;
    await this.#outbox.log(thread, { ...run, decision: raised ? 'second_opinion_alert' : 'second_opinion_agrees' });
    if (raised) await this.#raiseAlert(thread, message, raised, reading.dangers.length > 0 ? reading.dangers : ['other_urgent'], 'ai');
    return reading;
  }

  /** Answers a message that is not an emergency, or passes it to a person. */
  async #answer(thread: Thread, message: Message, reading: Reading | undefined): Promise<void> {
    const { text } = message;
    const doctors = (await thread.store.doctors.list()).filter((doctor) => doctor.active);
    const byRules = understand(text, this.#services.clock.now(), doctors);
    const isUnclear = byRules.intent === undefined || byRules.intent === 'greeting';
    const understanding = { ...byRules, intent: (isUnclear ? reading?.intent : undefined) ?? byRules.intent, speciality: byRules.speciality ?? reading?.speciality };
    const triage = triageMessage(text, await this.#knownNames(thread));
    if (reading?.medical) triage.route = 'clinical';

    if (byRules.intent === 'stop' && triage.route === 'automatic') return this.#stop(thread, message);
    if (thread.patient.optedOutAt) {
      if (!/^\s*start\s*$/i.test(text)) return this.#handOff(thread, message, 'front_desk', triage, false);
      thread.patient = await thread.store.patients.update(thread.patient.id, { optedOutAt: undefined, updatedAt: this.#now() });
      await this.#recordCareConsent(thread, text);
    }
    if (thread.conversation.agentsPausedAt) return this.#handOff(thread, message, 'front_desk', triage, false);

    const answer = this.#answerIn(thread, text, triage, understanding);
    if (await this.#needsGuardian(thread, answer)) {
      if (triage.route !== 'automatic') await this.#handOff(thread, message, triage.route === 'clinical' ? 'clinical' : 'front_desk', triage, false);
      return this.#requestGuardian(thread, message);
    }
    if (triage.route === 'clinical') {
      await this.#handOff(thread, message, 'clinical', triage, true);
      if (answer?.kind === 'comment') await this.#runSpecialist(thread, message, understanding, { answer: { ...answer, text: CLINICAL_COMMENT }, quiet: true });
      if (!triage.administrative || understanding.intent !== 'book') return;
    } else if (triage.route === 'person' && !answer) {
      // When the AI recognised the request, the patient gets an answer now. A person still reads the message.
      const isRecognised = reading?.intent !== undefined && understanding.intent === reading.intent;
      await this.#handOff(thread, message, 'front_desk', triage, !isRecognised);
      if (!isRecognised) return;
    }
    const wantsOpening = !answer && !thread.conversation.pending && !FRIENDLY_REPLIES.includes(understanding.intent);
    const answered = await this.#runSpecialist(thread, message, understanding, { answer, opening: wantsOpening ? reading?.opening : undefined });
    if (answered || triage.route === 'clinical') return;
    if (triage.route === 'person' && !answer) await this.#acknowledge(thread, 'front_desk');
    else await this.#handOff(thread, message, 'front_desk', triage, true);
  }

  /** Sends a reply typed by staff, exactly as written. */
  async sendStaffReply(clinicId: string, conversationId: string, staffId: string, text: string, clinical = false): Promise<Verdict> {
    const thread = await this.#threadById(clinicId, conversationId);
    return this.#outbox.send(thread, { kind: 'staff', staffId }, { text, source: 'staff' }, { clinical });
  }

  /** Sends a draft from the approval inbox. The other rules, such as opt-out, are checked again now. */
  async approve(clinicId: string, approvalId: string, staffId: string, editedText?: string): Promise<Verdict> {
    const store = this.#services.store.forClinic(clinicId);
    const approval = await store.approvals.get(approvalId);
    if (approval?.status !== 'pending') throw new Error('This draft has already been handled');
    const thread = await this.#threadById(clinicId, approval.conversationId);
    const verdict = await this.#outbox.send(
      thread,
      { kind: 'staff', staffId },
      { text: editedText ?? approval.draft, source: 'staff', purpose: approval.purpose },
      // An edited draft no longer matches the approved template, so after 24 hours only the original can go out.
      { template: editedText === undefined ? approval.template : undefined, asks: approval.asks },
    );
    if (verdict.decision === 'send') {
      await store.approvals.update(approvalId, { status: editedText === undefined ? 'approved' : 'edited', decidedBy: staffId, updatedAt: this.#now() });
    }
    return verdict;
  }

  #now(): string {
    return this.#services.clock.now().toISOString();
  }

  #stamp(clinicId: string): { id: string; clinicId: string; createdAt: string; updatedAt: string } {
    const now = this.#now();
    return { id: newId(), clinicId, createdAt: now, updatedAt: now };
  }

  async #openThread({ clinicId, from, text, profileName }: IncomingMessage): Promise<Thread> {
    const store = this.#services.store.forClinic(clinicId);
    const [clinic] = await store.clinics.list({ limit: 1 });
    if (!clinic) throw new Error('This clinic is not set up');
    let [patient] = await store.patients.list({ where: { phone: from }, limit: 1 });
    if (!patient) {
      const spoken = detectLanguage(text, 'en');
      patient = await store.patients.insert({ ...this.#stamp(clinicId), name: profileName?.trim() || 'New patient', phone: from, language: spoken });
      await store.consents.insert({ ...this.#stamp(clinicId), patientId: patient.id, purpose: 'care', granted: true, channel: 'whatsapp', text: clinic.consentTexts.care[spoken], recordedAt: this.#now() });
    }
    const language = detectLanguage(text, patient.language);
    if (language !== patient.language) patient = await store.patients.update(patient.id, { language, updatedAt: this.#now() });
    const [existing] = await store.conversations.list({ where: { patientId: patient.id }, limit: 1 });
    const conversation = existing ?? (await store.conversations.insert({ ...this.#stamp(clinicId), patientId: patient.id, status: 'new' }));
    return { clinic, store, patient, conversation };
  }

  async #threadById(clinicId: string, conversationId: string): Promise<Thread> {
    const conversation: Conversation | undefined = await this.#services.store.forClinic(clinicId).conversations.get(conversationId);
    if (!conversation) throw new Error('This conversation does not exist');
    return this.outreach.threadFor(clinicId, conversation.patientId);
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
      await this.#outbox.update(thread, { lastInboundAt: now });
      await this.events.emit('message', message);
      return message;
    } catch (error) {
      if (error instanceof ConflictError) return undefined;
      throw error;
    }
  }

  async #recordCareConsent({ store, patient }: Thread, text: string): Promise<void> {
    await store.consents.insert({ ...this.#stamp(patient.clinicId), patientId: patient.id, purpose: 'care', granted: true, channel: 'whatsapp', text, recordedAt: this.#now() });
  }

  async #knownNames({ store, clinic, patient }: Thread): Promise<string[]> {
    const [doctors, knowledge] = await Promise.all([store.doctors.list(), store.knowledge.list()]);
    return [clinic.name, patient.name, ...doctors.map((doctor) => doctor.name), ...knowledge.filter((entry) => entry.kind === 'insurance').map((entry) => entry.title)];
  }

  /** Reads the message as the answer to an open question. A new request, such as a booking, is not a comment. */
  #answerIn({ conversation: { pending } }: Thread, text: string, triage: Triage, understanding: Understanding): Answer | undefined {
    if (!pending) return undefined;
    const now = this.#services.clock.now();
    const isOpen = pending.expiresAt > now.toISOString();
    if (pending.kind === 'feedback_comment') {
      const isRequest = triage.route === 'automatic' && understanding.intent !== undefined;
      return isOpen && !isRequest ? { kind: 'comment', text } : undefined;
    }
    // A late code is still read, so the agent can say it has expired and send a new one.
    return isOpen || pending.kind === 'identity' || pending.kind === 'guardian_code' ? readAnswer(pending, text, now) : undefined;
  }

  /** True for a child whose parent or guardian has not agreed yet, unless this message is the agreement. */
  async #needsGuardian({ store, patient, conversation }: Thread, answer: Answer | undefined): Promise<boolean> {
    if (patient.dateOfBirth === undefined || ageOn(patient.dateOfBirth, this.#services.clock.now()) >= 18) return false;
    if (conversation.pending?.kind === 'guardian_code' && answer) return false;
    const [latest] = await store.consents.list({ where: { patientId: patient.id, purpose: 'guardian' }, orderBy: 'recordedAt', descending: true, limit: 1 });
    return latest?.granted !== true;
  }

  async #requestGuardian(thread: Thread, message: Message): Promise<void> {
    const { patient, conversation, clinic } = thread;
    const alreadyAsked = conversation.pending?.kind === 'guardian_code' && conversation.pending.expiresAt > this.#now();
    if (patient.guardian?.phone !== patient.phone || alreadyAsked) return this.#askFrontDesk(thread, 'A parent or guardian must agree before we can reply. Please call them', message.id);
    const tools = this.#tools('pre_visit', thread);
    await this.#apply(thread, message, 'pre_visit', await askGuardian({ tools, language: patient.language, clinic }), tools);
  }

  async #raiseAlert(thread: Thread, message: Message, level: 'emergency' | 'gentle', categories: ReturnType<typeof screenMessage>['categories'], raisedBy: 'rules' | 'ai'): Promise<void> {
    const { store, patient, clinic } = thread;
    let reply: string | undefined;
    await store.messages.update(message.id, { clinical: true });
    if (level === 'emergency') {
      // The guidance goes out before anything else is saved. If sending fails, staff are still alerted.
      reply = emergencyReply({ categories, language: patient.language, clinicNumbers: clinic.emergencyNumbers });
      try {
        await this.#outbox.deliver(thread, { kind: 'agent', agent: 'safety' }, reply);
      } catch {
        await this.#outbox.log(thread, { agent: 'safety', trigger: 'message', input: message.text, output: reply, decision: 'guidance_not_delivered' });
      }
      await this.#outbox.update(thread, { status: 'emergency', agentsPausedAt: this.#now(), pending: undefined });
    }
    const alert = await store.emergencyAlerts.insert({
      ...this.#stamp(patient.clinicId),
      conversationId: thread.conversation.id,
      patientId: patient.id,
      messageId: message.id,
      level,
      categories,
      raisedBy,
      status: 'active',
    });
    await this.events.emit('emergency', alert);
    await this.#outbox.log(thread, { agent: 'safety', trigger: 'message', input: message.text, output: reply, decision: level });
  }

  async #handOff(thread: Thread, message: Message, queue: Handoff['queue'], triage: Triage, acknowledge: boolean): Promise<void> {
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
    if (thread.conversation.status !== 'emergency') await this.#outbox.update(thread, { status: 'needs_staff' });
    await this.events.emit('handoff', handoff);
    await this.#outbox.log(thread, { agent: 'front_desk', trigger: 'message', input: message.text, decision: `to_${queue}` });
    if (acknowledge) await this.#acknowledge(thread, queue);
  }

  async #acknowledge(thread: Thread, queue: Handoff['queue']): Promise<void> {
    const text = wording[queue === 'clinical' ? 'sharedWithDoctor' : 'sharedWithStaff'][thread.patient.language]();
    await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text });
  }

  /** Gives staff a task with a reason, without repeating what the patient wrote. */
  async #askFrontDesk(thread: Thread, reason: string, messageId: string): Promise<void> {
    const handoff = await thread.store.handoffs.insert({
      ...this.#stamp(thread.patient.clinicId),
      conversationId: thread.conversation.id,
      patientId: thread.patient.id,
      messageId,
      queue: 'front_desk',
      blockedReason: reason,
      topics: [],
      unexplainedWords: [],
      status: 'open',
    });
    await this.#outbox.update(thread, { status: 'needs_staff' });
    await this.events.emit('handoff', handoff);
  }

  async #stop(thread: Thread, message: Message): Promise<void> {
    const { store, patient } = thread;
    // One confirmation is sent, then the opt-out blocks everything else.
    const text = wording.stopped[patient.language]();
    await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text });
    thread.patient = await store.patients.update(patient.id, { optedOutAt: this.#now(), updatedAt: this.#now() });
    for (const purpose of ['care', 'marketing'] as const) {
      await store.consents.insert({ ...this.#stamp(patient.clinicId), patientId: patient.id, purpose, granted: false, channel: 'whatsapp', text: message.text, recordedAt: this.#now() });
    }
    await this.#outbox.update(thread, { pending: undefined });
    await this.#outbox.log(thread, { agent: 'front_desk', trigger: 'message', input: message.text, output: text, decision: 'opted_out' });
  }

  #tools(agent: Specialist['id'], { patient, conversation, store }: Thread): ToolRunner {
    return new ToolRunner(agent, { clinicId: patient.clinicId, patientId: patient.id, conversationId: conversation.id, store, services: this.#services, queue: this.queue });
  }

  /** The Orchestrator: an answer goes to the agent that asked, and a new request to the agent that handles it. */
  #choose({ conversation: { pending }, patient }: Thread, understanding: Understanding, answer: Answer | undefined): Specialist | undefined {
    const isSlotAnswer = understanding.choice !== undefined || understanding.window?.exact === true || understanding.intent === 'yes' || understanding.intent === 'no';
    if (pending && (answer || ((pending.kind === 'slot_choice' || pending.kind === 'waitlist_offer') && isSlotAnswer))) return ownerOf(pending);
    return agentFor(patient.guardian ? { ...understanding, forChild: undefined } : understanding);
  }

  /** Returns false when no agent could help, so a person gets the message. */
  async #runSpecialist(thread: Thread, message: Message, first: Understanding, { answer, quiet, opening }: SpecialistOptions): Promise<boolean> {
    let understanding: Understanding | undefined = first;
    let current = answer;
    for (let step = 0; understanding && step < MAX_AGENTS_PER_MESSAGE; step++) {
      const specialist = this.#choose(thread, understanding, current);
      if (!specialist) return step > 0;
      const [setting] = await thread.store.agentSettings.list({ where: { agent: specialist.id }, limit: 1 });
      if (!mayAnswer(setting, thread.patient.language, this.#services.clock.now())) return step > 0;
      const tools = this.#tools(specialist.id, thread);
      let result: AgentResult | undefined;
      try {
        result = await specialist.handle({
          text: message.text,
          understanding,
          language: thread.patient.language,
          now: this.#services.clock.now(),
          clinic: thread.clinic,
          doctors: (await thread.store.doctors.list()).filter((doctor) => doctor.active),
          pending: thread.conversation.pending,
          answer: current,
          tools,
        });
      } catch (error) {
        await this.#outbox.log(thread, { agent: specialist.id, trigger: 'message', input: this.#loggable(message, current), decision: `failed: ${error instanceof Error ? error.name : 'unknown'}`, tools: tools.calls });
        return false;
      }
      if (!result) return step > 0;
      await this.#apply(thread, message, specialist.id, quiet ? { ...result, reply: undefined } : result, tools, { answer: current, opening: step === 0 ? opening : undefined });
      understanding = result.next;
      current = undefined;
    }
    return true;
  }

  /** Saves what an agent decided and sends its reply through the Supervisor. */
  async #apply(thread: Thread, message: Message, agent: Specialist['id'], result: AgentResult, tools: ToolRunner, { answer, opening }: SpecialistOptions = {}): Promise<void> {
    // A tool may have changed the patient, for example by confirming who they are.
    thread.patient = (await thread.store.patients.get(thread.patient.id)) ?? thread.patient;
    const status = result.status ?? (thread.conversation.status === 'new' ? 'open' : undefined);
    await this.#outbox.update(thread, { pending: result.pending, ...(status ? { status } : {}) });
    const input = this.#loggable(message, answer);
    if (result.needsStaff) {
      await this.#outbox.log(thread, { agent, trigger: 'message', input, decision: 'to_front_desk', tools: tools.calls });
      await this.#askFrontDesk(thread, result.needsStaff, message.id);
      const text = wording.sharedWithStaff[thread.patient.language]();
      await this.#outbox.send(thread, { kind: 'agent', agent }, { text }, { input });
    } else if (result.reply !== undefined) {
      await this.#outbox.send(thread, { kind: 'agent', agent }, { text: result.reply, asksGuardian: result.asksGuardian }, { input, tools: tools.calls, quotes: result.quotes, isPersonal: result.isPersonal, opening });
    } else {
      await this.#outbox.log(thread, { agent, trigger: 'message', input, decision: 'done', tools: tools.calls });
    }
    if (agent === 'feedback' && answer?.kind === 'rating') await this.#escalate(thread);
    if (result.status === 'booked') await this.outreach.prepareVisit(thread);
  }

  async #escalate({ store, patient }: Thread): Promise<void> {
    const [latest] = await store.feedback.list({ where: { patientId: patient.id }, descending: true, limit: 1 });
    if (latest?.escalatedAt) await this.events.emit('escalation', latest);
  }

  /** Codes, dates of birth and names are kept out of the agent log. */
  #loggable(message: Message, answer: Answer | undefined): string {
    return answer && answer.kind !== 'rating' && answer.kind !== 'comment' ? `[${answer.kind}]` : message.text;
  }
}
