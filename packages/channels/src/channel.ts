import type { Language, TemplateUse } from '@carecrew/core';

export interface OutgoingText {
  clinicId: string;
  /** A phone number, or the WhatsApp user id of someone who hides their number. */
  to: string;
  text: string;
  /** Set when an approved WhatsApp template is used, which is required after 24 hours. */
  template?: TemplateUse & {
    language: Language;
    /** What this wording is called at WhatsApp. */
    whatsappName?: string;
  };
  /** Adds WhatsApp's own button for sharing a phone number. */
  asksPhone?: boolean;
}

/** A way to reach patients. Real and simulated channels behave the same to the rest of the app. */
export interface ChannelAdapter {
  readonly name: string;
  send(message: OutgoingText): Promise<{ externalId: string }>;
}

/** Why a message did not go out. `isTemporary` means that trying again later can work. */
export class ChannelError extends Error {
  readonly isTemporary: boolean;
  readonly code: number | undefined;

  constructor(message: string, { isTemporary, code }: { isTemporary: boolean; code?: number }) {
    super(message);
    this.name = 'ChannelError';
    this.isTemporary = isTemporary;
    this.code = code;
  }
}

/** What the front desk reads when a message did not arrive, from WhatsApp's error number. */
export function deliveryProblem(code: number | undefined): string {
  switch (code) {
    case 131026:
      return 'WhatsApp could not deliver a message. This number may not be on WhatsApp. Please call the patient';
    case 131047:
      return 'WhatsApp did not send a message, because the patient has not written in the last 24 hours. Please call them';
    case 131050:
    case 130403:
      return 'This patient does not accept messages from the clinic on WhatsApp. Please call them if it is important';
    default:
      return 'WhatsApp could not deliver a message to this patient. Please call them if it is important';
  }
}
