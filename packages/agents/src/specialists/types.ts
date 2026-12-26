import type { AgentId, Clinic, Conversation, Doctor, Language, Pending } from '@carecrew/core';
import type { Answer } from '../answers';
import type { SendOptions } from '../outbox';
import type { ToolRunner } from '../tools';
import type { Intent, Understanding } from '../understand';

export interface AgentInput {
  text: string;
  understanding: Understanding;
  language: Language;
  now: Date;
  clinic: Clinic;
  doctors: readonly Doctor[];
  /** The question this agent asked earlier, if it is still open. */
  pending: Pending | undefined;
  /** Set when the message answers that question. */
  answer?: Answer;
  tools: ToolRunner;
}

/** What an agent wants to happen. The Supervisor checks the reply before anything is sent. */
export interface AgentResult {
  /** Missing when the agent only hands over to staff or to another agent. */
  reply?: string;
  pending?: Pending;
  status?: Conversation['status'];
  quotes?: SendOptions['quotes'];
  asksGuardian?: boolean;
  /** Holds a private link or money matters, so only an agent on "Full auto" sends it without approval. */
  isPersonal?: boolean;
  /** A person must take over. The text is shown to the front desk as the reason. The patient reads that the team will write, below the reply if there is one. */
  needsStaff?: string;
  /** Another agent continues with this request after the reply. */
  next?: Understanding;
}

export interface Specialist {
  id: AgentId;
  intents: readonly Intent[];
  /** Questions this agent asks. It gets the answers too. */
  asks: readonly Pending['kind'][];
  /** Returns nothing when the agent cannot help, so a person gets the message. */
  handle(input: AgentInput): Promise<AgentResult | undefined>;
}

export const isOpen = (pending: Pending, now: Date) => pending.expiresAt > now.toISOString();
export const inMs = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();
