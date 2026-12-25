import type { ChannelAdapter, TemplateLibrary } from '@carecrew/channels';
import type { Clinic, Clock, Conversation, EmergencyAlert, Feedback, Handoff, Job, Message, Patient } from '@carecrew/core';
import type { LlmProvider } from '@carecrew/llm';
import type { SmsSender } from '@carecrew/notify';
import type { Cipher } from '@carecrew/security';
import type { ClinicStore, Store } from '@carecrew/store';

/** Everything the agents need from outside. Each part can be a mock or a real service. */
export interface Services {
  store: Store;
  clock: Clock;
  channel: ChannelAdapter;
  /** Where WhatsApp keeps the approved wording. Missing while WhatsApp is simulated. */
  templates?: TemplateLibrary;
  sms: SmsSender;
  /** Gives a second opinion on each message. Everything works without its answer. */
  llm: LlmProvider;
  cipher: Cipher;
  /** Public address of the app, used in links sent to patients. */
  appUrl: string;
  onError: (error: unknown) => void;
}

export type PipelineEvents = {
  emergency: EmergencyAlert;
  handoff: Handoff;
  message: Message;
  /** A poor rating that a manager must see now. */
  escalation: Feedback;
  deadJob: Job;
};

/** One conversation with its patient. */
export interface Thread {
  clinic: Clinic;
  store: ClinicStore;
  patient: Patient;
  conversation: Conversation;
}
