import { deliveryProblem } from '@carecrew/channels';
import { EventBus, JobQueue, MINUTE_MS, newId, type Conversation, type Handoff, type Job, type MediaKind, type Message, type Patient } from '@carecrew/core';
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
import { forTest, understand, type Intent, type Understanding } from './understand';
import { detectLanguage, wording } from './wording';

/** Who wrote. WhatsApp always gives at least one of the two, because people can hide their number. */
export interface Sender {
  phone?: string;
  whatsappId?: string;
}
export interface IncomingMessage {
  clinicId: string;
  from: string | Sender;
  /** Empty when a file came without any words. */
  text: string;
  media?: MediaKind;
  /** The channel's id for this message, so a repeated delivery is ignored. */
  externalId: string;
  profileName?: string;
  /** When it was written, if it arrived late. */
  sentAt?: string;
}
export interface Delivery {
  externalId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  /** WhatsApp's number for what went wrong. */
  code?: number;
}

/** An agent can pass a request on once, such as from the consent step to booking. */
const MAX_AGENTS_PER_MESSAGE = 2;
/** Earlier messages the AI sees, so it can understand one that only makes sense together with the last. */
const EARLIER_MESSAGES = 3;
const EARLIER_MS = 30 * MINUTE_MS;
/** After this, the work on a message must have stopped halfway, for example because the server restarted. */
const UNFINISHED_AFTER_MS = 2 * MINUTE_MS;
/** Someone who sends five photos in a row gets one answer. */
const SAME_ANSWER_MS = 10 * MINUTE_MS;
const PROGRESS: Readonly<Record<Message['status'], number>> = { received: 0, queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
const FILE_NAMES: Readonly<Record<MediaKind, string>> = { audio: 'a voice message', image: 'a photo', video: 'a video', document: 'a document', location: 'a location', contact: 'a contact', other: 'something' };
const URGENCY = { none: 0, gentle: 1, emergency: 2 } as const;
/** Replies to these are friendly already. */
/** "Skin doctor please" */
const MAX_WORDS_IN_DEPARTMENT = 3;
const FRIENDLY_REPLIES: readonly (Intent | undefined)[] = ['greeting', 'thanks', 'noted', 'language', 'person', 'yes', 'no'];
/** What "yes" means after a message that the clinic started. */
const YES_AFTER: Readonly<Record<string, Intent>> = { report_ready: 'report', care_notice: 'reminder', follow_up_due: 'book', missed_visit: 'book', visit_cancelled: 'book' };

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

  constructor(services: Services) {
    this.#services = services;
    this.events = new EventBus<PipelineEvents>(services.onError);
    const handlers = { ...Outreach.handlers(() => this.outreach), unfinished_message: (job: Job) => this.#finishLate(job) };
    this.queue = new JobQueue(services.store.jobs, services.clock, handlers, (job) => void this.events.emit('deadJob', job));
    this.#outbox = new Outbox(services, this.events);
    this.outreach = new Outreach(services, this.#outbox, this.queue);
  }

  async receive(incoming: IncomingMessage): Promise<void> {
    await (await this.accept(incoming))?.();
  }

  /**
   * Saves a message and returns the rest of the work. A saved message is never lost: if the work stops halfway, it is
   * checked for danger again and a person gets it. Returns nothing for a message that is already here.
   */
  async accept(incoming: IncomingMessage): Promise<(() => Promise<void>) | undefined> {
    const { clinicId, externalId } = incoming;
    const { phone, whatsappId } = senderOf(incoming.from);
    // Two first messages can arrive together, and must not make two patients.
    const sender = this.#services.cipher.fingerprint(phone ?? whatsappId ?? '', `sender:${clinicId}`);
    const { thread, message } = await this.#services.store.exclusive(`sender:${sender}`, async () => {
      const thread = await this.#openThread(incoming);
      return { thread, message: await this.#saveIncoming(thread, incoming) };
    });
    const saved = message ?? (await thread.store.messages.list({ where: { externalId }, limit: 1 }))[0];
    if (saved?.status !== 'queued') return undefined;
    await this.queue.add({ clinicId, type: 'unfinished_message', payload: { messageId: saved.id }, runAt: new Date(this.#services.clock.now().getTime() + UNFINISHED_AFTER_MS), key: `message:${saved.id}` });
    return message && (() => this.#process(thread, message));
  }

  async #process(thread: Thread, message: Message): Promise<void> {
    const isFirst = thread.conversation.status === 'new';
    await this.#services.store.exclusive(`message:${message.id}`, async () => {
      await this.#handle(thread, message);
      await this.#settle(message);
    });
    if (thread.patient.phone === undefined && (isFirst || thread.conversation.status === 'emergency')) {
      await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text: wording.askPhone[thread.patient.language]() }, { asksPhone: true });
    }
  }

  async #settle(message: Message): Promise<void> {
    await this.#services.store.forClinic(message.clinicId).messages.update(message.id, { status: 'received', updatedAt: this.#now() });
    await this.queue.cancel(message.clinicId, `message:${message.id}`);
  }

  /** Part of an answer may have gone out already, so the message is not answered again. A person takes over. */
  async #finishLate({ clinicId, payload }: Job): Promise<void> {
    const store = this.#services.store.forClinic(clinicId);
    const id = String(payload['messageId']);
    await this.#services.store.exclusive(`message:${id}`, async () => {
      const message = await store.messages.get(id);
      if (message?.status !== 'queued') return;
      const thread = await this.#threadById(clinicId, message.conversationId);
      const where = { messageId: id };
      const [[alert], [task]] = await Promise.all([store.emergencyAlerts.list({ where, limit: 1 }), store.handoffs.list({ where, limit: 1 })]);
      const screen = screenMessage(message.text);
      if (screen.level !== 'none' && !alert) await this.#raiseAlert(thread, message, screen.level, screen.categories, 'rules');
      if (screen.level !== 'emergency' && alert?.level !== 'emergency' && !task) {
        const { names, offers } = await this.#clinicWords(thread);
        const triage = triageMessage(message.text, names, offers);
        if (triage.route === 'clinical') await this.#handOff(thread, message, 'clinical', triage, false);
        else await this.#askFrontDesk(thread, 'CareCrew was interrupted while it worked on this message. Please check whether it was answered', id);
      }
      await this.#settle(message);
    });
  }

  async #handle(thread: Thread, message: Message): Promise<void> {
    const { text } = message;
    // Safety always runs first, on the raw text, for every patient in every state.
    const screen = screenMessage(text);
    if (screen.level !== 'none') {
      await this.#raiseAlert(thread, message, screen.level, screen.categories, 'rules');
      if (screen.level === 'emergency') return;
    } else {
      await this.#outbox.log(thread, { agent: 'safety', trigger: 'message', input: text, decision: 'clear' });
    }

    // The second opinion raises its own alert, so an emergency never waits for an earlier message to be answered.
    const opinion = this.#secondOpinion(thread, message, screen.level);
    opinion.catch(() => undefined);
    // Replies in one conversation go out in order.
    await this.#services.store.exclusive(`conversation:${thread.conversation.id}`, async () => {
      const reading = await opinion;
      if (reading?.level === 'emergency') return;
      // Time has passed, so staff may have taken over or another message may have been an emergency.
      thread.conversation = (await thread.store.conversations.get(thread.conversation.id)) ?? thread.conversation;
      thread.patient = (await thread.store.patients.get(thread.patient.id)) ?? thread.patient;
      if (message.media) await this.#answerFile(thread, message, message.media);
      else await this.#answer(thread, message, reading);
    });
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

  /** Nobody has checked what is in a file, so the patient is asked to write and a person is told. */
  async #answerFile(thread: Thread, message: Message, media: MediaKind): Promise<void> {
    const { store, patient, conversation } = thread;
    const reply = wording.cannotOpen[patient.language]();
    const [last] = await store.messages.list({ where: { conversationId: conversation.id, direction: 'outbound' }, orderBy: 'sentAt', descending: true, limit: 1 });
    const isAnswered = last?.text === reply && this.#services.clock.now().getTime() - Date.parse(last.sentAt) < SAME_ANSWER_MS;
    const { names, offers } = await this.#clinicWords(thread);
    const triage = triageMessage(message.text, names, offers);
    if (message.text && triage.route === 'clinical') await this.#handOff(thread, message, 'clinical', triage, false);
    else if (!isAnswered) await this.#askFrontDesk(thread, `The patient sent ${FILE_NAMES[media]}, which CareCrew cannot open. Please call them if they do not write`, message.id);
    if (!isAnswered && !conversation.agentsPausedAt && !patient.optedOutAt) await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text: reply }, { input: message.text });
  }

  /** Follows a message on its way to the patient. Returns false if it is not one of ours. */
  async delivery(clinicId: string, { externalId, status, code }: Delivery): Promise<boolean> {
    const store = this.#services.store.forClinic(clinicId);
    const [message] = await store.messages.list({ where: { externalId }, limit: 1 });
    if (message?.direction !== 'outbound') return false;
    // The updates can arrive in any order, and more than once.
    if (PROGRESS[status] <= PROGRESS[message.status]) return true;
    await store.messages.update(message.id, { status, updatedAt: this.#now() });
    if (status !== 'failed') return true;
    const thread = await this.#threadById(clinicId, message.conversationId);
    if (message.author.kind === 'agent' && message.author.agent === 'safety') {
      await this.#outbox.log(thread, { agent: 'safety', trigger: 'delivery', input: '', output: message.text, decision: 'guidance_not_delivered' });
      return true;
    }
    const template = message.templateId === undefined ? undefined : await store.templates.get(message.templateId);
    if (template?.name === 'appointment_reminder' && (await this.outreach.remindBySms(thread))) return true;
    await this.#askFrontDesk(thread, deliveryProblem(code), message.id);
    return true;
  }

  /** The patient pressed WhatsApp's button to share their own number. */
  async phoneShared(clinicId: string, whatsappId: string, phone: string): Promise<void> {
    const store = this.#services.store.forClinic(clinicId);
    const [patient] = await store.patients.list({ where: { whatsappId }, limit: 1 });
    if (!patient || patient.phone !== undefined) return;
    const [other] = await store.patients.list({ where: { phone }, limit: 1 });
    await store.patients.update(patient.id, { phone, updatedAt: this.#now() });
    const thread = await this.outreach.threadFor(clinicId, patient.id);
    await this.#outbox.update(thread, { lastInboundAt: this.#now() });
    if (other) await this.#askFrontDesk(thread, 'Another patient already has the number this person shared. Please check whether they are the same person');
    await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text: wording.thanks[patient.language]() });
  }

  /** WhatsApp says that someone moved to another number. Staff check it, because the old one may soon belong to a stranger. */
  async numberChanged(clinicId: string, before: Sender, whatsappId: string | undefined): Promise<void> {
    const patient = await this.#findPatient(clinicId, before);
    if (!patient) return;
    const store = this.#services.store.forClinic(clinicId);
    const isNews = whatsappId === undefined || patient.whatsappId !== whatsappId;
    await store.patients.update(patient.id, { whatsappId: whatsappId ?? patient.whatsappId, phoneVerifiedAt: undefined, updatedAt: this.#now() });
    if (!isNews || patient.phone === undefined) return;
    await this.#askFrontDesk(await this.outreach.threadFor(clinicId, patient.id), 'This patient has moved to another WhatsApp number. Please ask for the new number and correct it here');
  }

  async #findPatient(clinicId: string, { phone, whatsappId }: Sender): Promise<Patient | undefined> {
    const { patients } = this.#services.store.forClinic(clinicId);
    const [byPhone] = phone === undefined ? [] : await patients.list({ where: { phone }, limit: 1 });
    const [byId] = byPhone || whatsappId === undefined ? [] : await patients.list({ where: { whatsappId }, limit: 1 });
    return byPhone ?? byId;
  }

  /** Answers a message that is not an emergency, or passes it to a person. */
  async #answer(thread: Thread, message: Message, reading: Reading | undefined): Promise<void> {
    const { text } = message;
    const doctors = (await thread.store.doctors.list()).filter((doctor) => doctor.active);
    const { names, offers, insurers } = await this.#clinicWords(thread);
    const byRules = understand(text, this.#services.clock.now(), doctors, insurers);
    const isUnclear = byRules.intent === undefined || byRules.intent === 'greeting';
    const understanding = forTest(text, { ...byRules, intent: (isUnclear ? reading?.intent : undefined) ?? byRules.intent, speciality: byRules.speciality ?? reading?.speciality }, doctors);
    const triage = triageMessage(text, names, offers);
    if (reading?.medical) triage.route = 'clinical';
    else await this.#completeAnswer(thread, understanding, triage);

    if (byRules.intent === 'stop' && triage.route === 'automatic') return this.#stop(thread, message);
    if (thread.patient.optedOutAt) {
      if (!/^\s*start\s*$/i.test(text)) return this.#handOff(thread, message, 'front_desk', triage, false);
      thread.patient = await thread.store.patients.update(thread.patient.id, { optedOutAt: undefined, updatedAt: this.#now() });
      await this.#recordCareConsent(thread, text);
    }
    if (thread.conversation.agentsPausedAt) return this.#handOff(thread, message, 'front_desk', triage, false);
    if (understanding.language && triage.route === 'automatic') thread.patient = await thread.store.patients.update(thread.patient.id, { language: understanding.language, updatedAt: this.#now() });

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
    if (triage.route === 'person' && !answer) await this.#acknowledge(thread, 'front_desk', triage);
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
    const { phone, whatsappId } = senderOf(from);
    let patient = await this.#findPatient(clinicId, { phone, whatsappId });
    if (!patient) {
      const spoken = detectLanguage(text, 'en');
      patient = await store.patients.insert({ ...this.#stamp(clinicId), name: profileName?.trim() || 'New patient', phone, whatsappId, language: spoken });
      await store.consents.insert({ ...this.#stamp(clinicId), patientId: patient.id, purpose: 'care', granted: true, channel: 'whatsapp', text: clinic.consentTexts.care[spoken], recordedAt: this.#now() });
    }
    const language = detectLanguage(text, patient.language);
    // Someone can hide or show their number later, so both ways to find them are kept.
    const isNewId = whatsappId !== undefined && whatsappId !== patient.whatsappId;
    const isNewPhone = phone !== undefined && patient.phone === undefined;
    if (language !== patient.language || isNewId || isNewPhone) {
      patient = await store.patients.update(patient.id, { language, whatsappId: whatsappId ?? patient.whatsappId, phone: patient.phone ?? phone, updatedAt: this.#now() });
    }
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
    // WhatsApp gives whole seconds, so its time is used only when a message was held up on the way.
    const isLate = incoming.sentAt !== undefined && Date.parse(now) - Date.parse(incoming.sentAt) > MINUTE_MS;
    const sentAt = isLate && incoming.sentAt !== undefined ? incoming.sentAt : now;
    try {
      const message = await thread.store.messages.insert({
        ...this.#stamp(incoming.clinicId),
        conversationId: thread.conversation.id,
        patientId: thread.patient.id,
        direction: 'inbound',
        author: { kind: 'patient' },
        text: incoming.text,
        media: incoming.media,
        status: 'queued',
        sentAt,
        externalId: incoming.externalId,
      });
      if (sentAt > (thread.conversation.lastInboundAt ?? '')) await this.#outbox.update(thread, { lastInboundAt: sentAt });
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

  /** The names a message may contain, and the names of the clinic's departments, tests and packages. */
  async #clinicWords({ store, clinic, patient }: Thread): Promise<{ names: string[]; offers: string[]; insurers: string[] }> {
    const [doctors, knowledge] = await Promise.all([store.doctors.list(), store.knowledge.list()]);
    const titles = (kinds: readonly string[]) => knowledge.filter((entry) => kinds.includes(entry.kind)).map((entry) => entry.title);
    const insurers = titles(['insurance']);
    return { names: [clinic.name, patient.name, ...doctors.map((doctor) => doctor.name), ...insurers], offers: [...doctors.map((doctor) => doctor.speciality), ...titles(['service', 'package'])], insurers };
  }

  /** Reads a short answer such as "ok" or "Monday evening" together with what was said before it. */
  async #completeAnswer({ store, conversation }: Thread, understanding: Understanding, triage: Triage): Promise<void> {
    const { pending } = conversation;
    const isPlain = triage.topics.length === 0 && triage.unexplained.length === 0;
    const isOpen = pending !== undefined && pending.expiresAt > this.#now();
    if (isOpen && (pending.kind === 'slot_choice' || pending.kind === 'which_doctor')) {
      // "Skin" answers "Which doctor would you like to see?". On its own it could be a complaint.
      const isDepartment = pending.kind === 'which_doctor' && understanding.speciality !== undefined && triage.topics.length === 0 && triage.unexplained.length <= 1 && triage.words <= MAX_WORDS_IN_DEPARTMENT;
      const isAnswer = understanding.choice !== undefined || understanding.otherTimes || understanding.intent === 'yes' || understanding.intent === 'no';
      if ((understanding.intent === undefined && understanding.window && isPlain) || isDepartment) {
        understanding.intent = 'book';
        triage.route = 'automatic';
        return;
      }
      if (isAnswer && isPlain) triage.route = 'automatic';
    }
    if (pending !== undefined || triage.route !== 'automatic' || (understanding.intent !== 'yes' && understanding.intent !== 'no')) return;
    const where = { conversationId: conversation.id };
    const [last] = await store.messages.list({ where: { ...where, direction: 'outbound' }, orderBy: 'sentAt', descending: true, limit: 1 });
    // A person who wrote last is waiting for this answer.
    if (last?.author.kind === 'staff') return;
    const runs = await store.agentRuns.list({ where, descending: true });
    const trigger = runs.find((run) => run.output !== undefined && run.decision === 'send')?.trigger ?? '';
    understanding.intent = (understanding.intent === 'yes' ? YES_AFTER[trigger] : undefined) ?? 'noted';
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
    if (!patient.guardian?.phone || patient.guardian.phone !== patient.phone || alreadyAsked) return this.#askFrontDesk(thread, 'A parent or guardian must agree before we can reply. Please call them', message.id);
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
    if (acknowledge) await this.#acknowledge(thread, queue, triage);
  }

  async #acknowledge(thread: Thread, queue: Handoff['queue'], triage: Triage): Promise<void> {
    const reply = queue === 'clinical' ? wording.sharedWithDoctor : triage.unexplained.length > 0 || !triage.administrative ? wording.notUnderstood : wording.sharedWithStaff;
    const text = reply[thread.patient.language]();
    await this.#outbox.send(thread, { kind: 'agent', agent: 'front_desk' }, { text });
  }

  /** Gives staff a task with a reason, without repeating what the patient wrote. */
  async #askFrontDesk(thread: Thread, reason: string, messageId?: string): Promise<void> {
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
    if (thread.conversation.status !== 'emergency') await this.#outbox.update(thread, { status: 'needs_staff' });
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
    const isSlotAnswer = understanding.choice !== undefined || understanding.otherTimes === true || understanding.window?.exact === true || understanding.intent === 'yes' || understanding.intent === 'no';
    if (pending && (answer || ((pending.kind === 'slot_choice' || pending.kind === 'which_doctor' || pending.kind === 'waitlist_offer') && isSlotAnswer))) return ownerOf(pending);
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
    // "What are the fees?" while choosing a time leaves the choice open, so "1" still books it.
    const asked = thread.conversation.pending;
    const pending = result.pending ?? (asked && ownerOf(asked)?.id !== agent ? asked : undefined);
    await this.#outbox.update(thread, { pending, ...(status ? { status } : {}) });
    const input = this.#loggable(message, answer);
    if (result.needsStaff) {
      await this.#outbox.log(thread, { agent, trigger: 'message', input, decision: 'to_front_desk', tools: tools.calls });
      await this.#askFrontDesk(thread, result.needsStaff, message.id);
      const text = [result.reply, wording.sharedWithStaff[thread.patient.language]()].filter((part) => part !== undefined).join('\n\n');
      await this.#outbox.send(thread, { kind: 'agent', agent }, { text }, { input, quotes: result.quotes });
    } else if (result.reply !== undefined) {
      const author = { kind: 'agent', agent } as const;
      const verdict = await this.#outbox.send(thread, author, { text: result.reply, asksGuardian: result.asksGuardian }, { input, tools: tools.calls, quotes: result.quotes, isPersonal: result.isPersonal, opening });
      // A reply that waits for approval must not leave the patient in silence. "Draft only" means that nothing is sent.
      const [setting] = verdict.decision === 'needs_approval' ? await thread.store.agentSettings.list({ where: { agent }, limit: 1 }) : [];
      if (verdict.decision === 'needs_approval' && setting?.autonomy !== 'draft_only') await this.#outbox.send(thread, author, { text: wording.sharedWithStaff[thread.patient.language]() }, { input });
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

const senderOf = (from: string | Sender): Sender => (typeof from === 'string' ? { phone: from } : from);
