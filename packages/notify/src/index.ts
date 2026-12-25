/**
 * SMS carries one-time codes, because it proves who holds the phone separately from the chat. It also carries a visit
 * reminder when WhatsApp could not deliver one.
 */
export interface SmsSender {
  readonly name: string;
  send(message: SmsMessage): Promise<void>;
}
/** SMS providers in India only send registered wording, so the changing parts are given separately too. */
export type SmsMessage = { to: string; text: string } & ({ kind: 'code'; code: string } | { kind: 'reminder'; clinic: string; time: string; phone: string });

export interface EmailSender {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

const MAX_KEPT = 200;

/** Keeps messages in memory instead of sending them. The simulator and the demo inbox read them from here. */
class Outbox<Message> {
  readonly name = 'mock';
  readonly sent: Message[] = [];

  send(message: Message): Promise<void> {
    this.sent.push(message);
    if (this.sent.length > MAX_KEPT) this.sent.shift();
    return Promise.resolve();
  }
}

export class MockSmsSender extends Outbox<SmsMessage> implements SmsSender {
  /** The last code sent, to one phone or to any. */
  lastCode(phone?: string): { text: string; code: string } | undefined {
    const message = this.sent.findLast((item) => item.kind === 'code' && (phone === undefined || item.to === phone));
    return message?.kind === 'code' ? { text: message.text, code: message.code } : undefined;
  }
}
export class MockEmailSender extends Outbox<EmailMessage> implements EmailSender {}

export { Msg91SmsSender } from './msg91';
export { SmtpEmailSender } from './smtp';
