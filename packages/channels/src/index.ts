import { newId, type Language, type TemplateUse } from '@carecrew/core';

export interface OutgoingText {
  clinicId: string;
  to: string;
  text: string;
  /** Set when an approved WhatsApp template is used, which is required after 24 hours. */
  template?: TemplateUse & { language: Language };
}

/** A way to reach patients. Real and simulated channels behave the same to the rest of the app. */
export interface ChannelAdapter {
  readonly name: string;
  send(message: OutgoingText): Promise<{ externalId: string }>;
}

/** Stands in for WhatsApp in demo mode and tests. Nothing leaves the computer. */
export class SimulatedWhatsAppChannel implements ChannelAdapter {
  readonly name = 'simulated';
  readonly sent: OutgoingText[] = [];
  /** Makes the next sends fail, to test retries. */
  failNext = 0;

  send(message: OutgoingText): Promise<{ externalId: string }> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      return Promise.reject(new Error('Simulated channel failure'));
    }
    this.sent.push(message);
    return Promise.resolve({ externalId: `sim.${newId()}` });
  }
}
