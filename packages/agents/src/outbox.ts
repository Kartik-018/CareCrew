import { ChannelError, deliveryProblem } from '@carecrew/channels';
import { ageOn, DAY_MS, newId, type AgentId, type EventBus, type Message, type Pending, type TemplateUse } from '@carecrew/core';
import { checkOutgoing, COURTESY_WORDS, isCourtesy, REPLY_WINDOW_MS, type OutgoingMessage, type PatientContext, type PolicyId, type Verdict } from '@carecrew/safety';
import { maskText } from '@carecrew/security';
import type { PipelineEvents, Services, Thread } from './services';
import type { ToolRunner } from './tools';

/** Reasons that mean the patient must not be contacted at all, so staff are not asked to follow up. */
const NO_CONTACT: readonly PolicyId[] = ['opted_out', 'no_consent'];
/** How long a confirmed phone may receive care reminders without a new code. */
const PHONE_TRUST_MS = 180 * DAY_MS;

export interface RunLog {
  agent: AgentId;
  trigger: string;
  input: string;
  output?: string;
  decision: string;
  tools?: ToolRunner['calls'];
  violations?: Verdict['violations'];
  /** Estimated cost of the AI call, if there was one. */
  costPaise?: number;
}

export interface SendOptions {
  trigger?: string;
  /** What the agent was answering. Masked before it is logged. */
  input?: string;
  tools?: ToolRunner['calls'];
  /** The approved template to use when the patient has not written in the last 24 hours. */
  template?: TemplateUse;
  clinical?: boolean;
  /** Records quoted word for word. The text is read from the store here, so an agent cannot pass off its own words as a doctor's. */
  quotes?: { knowledgeIds?: readonly string[]; carePlanIds?: readonly string[]; doctorIds?: readonly string[] };
  /** The question this message asks. It starts waiting for an answer once the message is sent. */
  asks?: Pending;
  /** A friendly line written by the AI. It is left out unless every check passes, and the fixed text never changes. */
  opening?: string;
  /** Holds a private link or money matters, so only an agent on "Full auto" sends it without approval. */
  isPersonal?: boolean;
  /** Adds WhatsApp's button for sharing a phone number. */
  asksPhone?: boolean;
}
type DeliverOptions = Pick<SendOptions, 'clinical' | 'asksPhone'> & { template?: TemplateUse & { whatsappName?: string }; templateId?: string };

type Draft = Pick<OutgoingMessage, 'text' | 'asksGuardian'> & { source?: OutgoingMessage['source']; purpose?: OutgoingMessage['purpose'] };

/** The Supervisor step. No agent or staff message can reach the channel without passing through `send`. */
export class Outbox {
  readonly #services: Services;
  readonly #events: EventBus<PipelineEvents>;

  constructor(services: Services, events: EventBus<PipelineEvents>) {
    this.#services = services;
    this.#events = events;
  }

  async send(thread: Thread, author: Message['author'], draft: Draft, options: SendOptions = {}): Promise<Verdict> {
    const { store, patient, conversation } = thread;
    const now = this.#services.clock.now();
    const setting = author.kind === 'agent' ? (await store.agentSettings.list({ where: { agent: author.agent }, limit: 1 }))[0] : undefined;
    const inWindow = conversation.lastInboundAt !== undefined && now.getTime() - Date.parse(conversation.lastInboundAt) < REPLY_WINDOW_MS;
    const useTemplate = !inWindow && options.template !== undefined;
    const [template] = useTemplate ? await store.templates.list({ where: { name: options.template?.name, language: patient.language }, limit: 1 }) : [];
    const plans = await Promise.all((options.quotes?.carePlanIds ?? []).map((id) => store.carePlans.get(id)));
    const entries = await Promise.all((options.quotes?.knowledgeIds ?? []).map((id) => store.knowledge.get(id)));
    const doctors = await Promise.all((options.quotes?.doctorIds ?? []).map((id) => store.doctors.get(id)));
    const isTrustedPhone = plans.length > 0 && patient.phoneVerifiedAt !== undefined && now.getTime() - Date.parse(patient.phoneVerifiedAt) < PHONE_TRUST_MS;
    const outgoing: OutgoingMessage = { source: 'template', purpose: 'care', ...draft, format: useTemplate ? 'whatsapp_template' : 'free_form' };

    const agreed = await this.#consents(thread);
    const context: PatientContext = {
      now,
      lastInboundAt: conversation.lastInboundAt === undefined ? undefined : new Date(conversation.lastInboundAt),
      optedOut: patient.optedOutAt !== undefined,
      careConsent: agreed('care'),
      marketingConsent: agreed('marketing'),
      isMinor: patient.dateOfBirth !== undefined && ageOn(patient.dateOfBirth, now) < 18,
      guardianConsent: agreed('guardian'),
      identityVerified: (conversation.identityVerifiedUntil ?? '') > now.toISOString() || isTrustedPhone,
      templateApproved: template?.approval === 'approved',
      verbatim: plans.filter((plan) => plan?.patientId === patient.id).map((plan) => plan?.text ?? ''),
      published: [thread.clinic.consentTexts.guardian[patient.language], ...entries.flatMap((entry) => (entry ? [entry.body, entry.title] : [])), ...doctors.map((doctor) => doctor?.speciality ?? '')],
    };
    const verdict = checkOutgoing(outgoing, context);
    const isHeld = setting?.autonomy === 'draft_only' || (setting?.autonomy === 'auto_safe' && options.isPersonal === true);
    const needsPerson = verdict.decision === 'needs_approval' || (verdict.decision === 'send' && isHeld);
    if (needsPerson && author.kind === 'agent') {
      await store.approvals.insert({
        ...this.#stamp(thread),
        conversationId: conversation.id,
        patientId: patient.id,
        agent: author.agent,
        draft: outgoing.text,
        purpose: outgoing.purpose,
        reason: verdict.violations[0]?.reason ?? (setting?.autonomy === 'draft_only' ? 'This agent is set to draft only' : 'This agent asks before it sends private links or payment details'),
        violations: verdict.violations,
        template: options.template,
        asks: options.asks,
        status: 'pending',
      });
      await this.update(thread, { status: 'needs_staff' });
    } else if (verdict.decision === 'send') {
      if (setting?.tone !== 'formal') outgoing.text = this.#withOpening(thread, options.opening, outgoing, context);
      const problem = await this.#tryDeliver(thread, author, outgoing.text, {
        template: useTemplate && options.template ? { ...options.template, whatsappName: template?.whatsappName } : undefined,
        templateId: template?.id,
        clinical: options.clinical,
        asksPhone: options.asksPhone,
      });
      if (problem) {
        const failed: Verdict = { decision: 'block', violations: [{ policy: 'not_delivered', reason: problem }] };
        if (author.kind === 'agent') {
          await this.#askStaff(thread, failed);
          await this.log(thread, { agent: author.agent, trigger: options.trigger ?? 'message', input: options.input ?? '', output: outgoing.text, decision: 'not_delivered', tools: options.tools, violations: failed.violations });
        }
        return failed;
      }
      if (options.asks) await this.update(thread, { pending: options.asks });
    } else if (author.kind === 'agent' && !verdict.violations.some((violation) => NO_CONTACT.includes(violation.policy))) {
      // A blocked reply must never leave the patient waiting in silence.
      await this.#askStaff(thread, verdict);
    }
    if (author.kind === 'agent') {
      await this.log(thread, {
        agent: author.agent,
        trigger: options.trigger ?? 'message',
        input: options.input ?? '',
        output: outgoing.text,
        decision: needsPerson ? 'needs_approval' : verdict.decision,
        tools: options.tools,
        violations: verdict.violations,
      });
    }
    return needsPerson && verdict.decision === 'send' ? { ...verdict, decision: 'needs_approval' } : verdict;
  }

  /** Says why a message can never arrive. When trying again later can help, the error goes on to the job queue. */
  async #tryDeliver(...message: Parameters<Outbox['deliver']>): Promise<string | undefined> {
    try {
      await this.deliver(...message);
      return undefined;
    } catch (error) {
      if (!(error instanceof ChannelError) || error.isTemporary) throw error;
      return deliveryProblem(error.code);
    }
  }

  /** Puts a message on the channel and saves it. Only the emergency guidance may call this without `send`. */
  async deliver(thread: Thread, author: Message['author'], text: string, { template, templateId, clinical, asksPhone }: DeliverOptions = {}): Promise<void> {
    const { patient, conversation, store } = thread;
    const to = patient.phone ?? patient.whatsappId;
    if (to === undefined) throw new ChannelError('This patient has no number', { isTemporary: false });
    const { externalId } = await this.#services.channel.send({
      clinicId: patient.clinicId,
      to,
      text,
      template: template && { ...template, language: patient.language },
      asksPhone,
    });
    const message = await store.messages.insert({
      ...this.#stamp(thread),
      conversationId: conversation.id,
      patientId: patient.id,
      direction: 'outbound',
      author,
      text,
      templateId,
      clinical: clinical === true ? true : undefined,
      status: 'sent',
      sentAt: this.#services.clock.now().toISOString(),
      externalId,
    });
    await this.#events.emit('message', message);
  }

  async update(thread: Thread, changes: Partial<Thread['conversation']>): Promise<void> {
    thread.conversation = await thread.store.conversations.update(thread.conversation.id, { ...changes, updatedAt: this.#services.clock.now().toISOString() });
  }

  async log(thread: Thread, run: RunLog): Promise<void> {
    const names = [thread.patient.name, thread.patient.guardian?.name ?? ''];
    const mask = (text: string) => maskText(text, names);
    await thread.store.agentRuns.insert({
      ...this.#stamp(thread),
      conversationId: thread.conversation.id,
      agent: run.agent,
      trigger: run.trigger,
      input: mask(run.input),
      tools: run.tools ?? [],
      output: run.output === undefined ? undefined : mask(run.output),
      violations: run.violations ?? [],
      decision: run.decision,
      costPaise: run.costPaise ?? 0,
    });
  }

  /** The Supervisor checks the friendly line as AI text. If anything is wrong with it, only the fixed text is sent. */
  #withOpening({ patient }: Thread, opening: string | undefined, outgoing: OutgoingMessage, context: PatientContext): string {
    const line = opening?.replace(/\s+/g, ' ').trim();
    if (!line || !isCourtesy(line, patient.language)) return outgoing.text;
    const text = `${line}\n\n${outgoing.text}`;
    const { decision } = checkOutgoing({ ...outgoing, text, source: 'ai' }, { ...context, approvedText: [outgoing.text, COURTESY_WORDS[patient.language]] });
    return decision === 'send' ? text : outgoing.text;
  }

  async #askStaff(thread: Thread, verdict: Verdict): Promise<void> {
    const handoff = await thread.store.handoffs.insert({
      ...this.#stamp(thread),
      conversationId: thread.conversation.id,
      patientId: thread.patient.id,
      queue: 'front_desk',
      blockedReason: verdict.violations.map((violation) => violation.reason).join('. '),
      topics: [],
      unexplainedWords: [],
      status: 'open',
    });
    if (thread.conversation.status !== 'emergency') await this.update(thread, { status: 'needs_staff' });
    await this.#events.emit('handoff', handoff);
  }

  /** The latest answer counts. If a yes and a no have the same time, the no wins. */
  async #consents({ store, patient }: Thread): Promise<(purpose: 'care' | 'marketing' | 'guardian') => boolean> {
    const consents = await store.consents.list({ where: { patientId: patient.id }, orderBy: 'recordedAt', descending: true });
    return (purpose) => {
      const answers = consents.filter((consent) => consent.purpose === purpose);
      const latest = answers.filter((consent) => consent.recordedAt === answers[0]?.recordedAt);
      return latest.length > 0 && latest.every((consent) => consent.granted);
    };
  }

  #stamp({ patient }: Thread): { id: string; clinicId: string; createdAt: string; updatedAt: string } {
    const now = this.#services.clock.now().toISOString();
    return { id: newId(), clinicId: patient.clinicId, createdAt: now, updatedAt: now };
  }
}
