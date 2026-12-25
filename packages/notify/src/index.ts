/** SMS carries one-time codes, because it proves who holds the phone separately from the chat. */
export interface SmsSender {
  readonly name: string;
  send(message: SmsMessage): Promise<void>;
}
export interface SmsMessage {
  to: string;
  text: string;
  /** The changing part of the text. SMS providers in India fill it into a registered template. */
  code: string;
}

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

export class MockSmsSender extends Outbox<SmsMessage> implements SmsSender {}
export class MockEmailSender extends Outbox<EmailMessage> implements EmailSender {}
