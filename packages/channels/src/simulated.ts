import { newId } from '@carecrew/core';
import type { ChannelAdapter, OutgoingText } from './channel';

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

/**
 * Lets the demo use a real WhatsApp number. The invented patients have numbers that cannot exist, so their messages stay
 * on this computer, and only a real person who writes to the number gets real answers.
 */
export class DemoWhatsAppChannel implements ChannelAdapter {
  readonly name = 'whatsapp';
  readonly #real: ChannelAdapter;
  readonly #simulated = new SimulatedWhatsAppChannel();

  constructor(real: ChannelAdapter) {
    this.#real = real;
  }

  send(message: OutgoingText): Promise<{ externalId: string }> {
    // No Indian mobile number starts with 1.
    return (message.to.startsWith('+911') ? this.#simulated : this.#real).send(message);
  }
}
