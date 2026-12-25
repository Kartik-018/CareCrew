import { newId } from '@carecrew/core';
import { ChannelError, type ChannelAdapter, type OutgoingText } from './channel';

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

/** The numbers of invented patients. No Indian mobile number starts with 1, so they can never reach a real person. */
export const isInventedPhone = (phone: string): boolean => phone.startsWith('+911');

/**
 * A WhatsApp number belongs to one clinic, so no other clinic can send from it. The demo can use a real number too: its
 * invented patients stay on this computer, and only a real person who writes to the number gets real messages.
 */
export class ClinicNumberChannel implements ChannelAdapter {
  readonly name: string;
  readonly #real: ChannelAdapter;
  readonly #owner: () => Promise<string>;
  readonly #simulated: SimulatedWhatsAppChannel | undefined;

  constructor(real: ChannelAdapter, owner: () => Promise<string>, { isDemo }: { isDemo: boolean }) {
    this.name = real.name;
    this.#real = real;
    this.#owner = owner;
    this.#simulated = isDemo ? new SimulatedWhatsAppChannel() : undefined;
  }

  async send(message: OutgoingText): Promise<{ externalId: string }> {
    const isOwner = message.clinicId === (await this.#owner());
    if (this.#simulated && (!isOwner || isInventedPhone(message.to))) return this.#simulated.send(message);
    if (!isOwner) throw new ChannelError('This clinic has no WhatsApp number', { isTemporary: false });
    return this.#real.send(message);
  }
}
