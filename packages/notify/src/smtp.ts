import { createTransport, type Transporter } from 'nodemailer';
import type { EmailMessage, EmailSender } from './index';

const TIMEOUT_MS = 15_000;
const TLS_FROM_THE_START = 465;

export interface SmtpOptions {
  host: string;
  port: number;
  user: string;
  password: string;
  /** "Demo Clinic <no-reply@example.com>" */
  from: string;
  /** Only for tests with a certificate nobody has signed. */
  trustAnyCertificate?: boolean;
}

/** Sends staff emails through any mail server. The password and the emails are never sent without encryption. */
export class SmtpEmailSender implements EmailSender {
  readonly name = 'smtp';
  readonly #transport: Transporter;
  readonly #from: string;

  constructor({ host, port, user, password, from, trustAnyCertificate }: SmtpOptions) {
    const secure = port === TLS_FROM_THE_START;
    this.#from = from;
    this.#transport = createTransport({
      host,
      port,
      secure,
      requireTLS: !secure,
      auth: { user, pass: password },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
      tls: { rejectUnauthorized: trustAnyCertificate !== true },
    });
  }

  async send({ to, subject, text }: EmailMessage): Promise<void> {
    // As an object, so a name with a comma in it can never become a second receiver.
    const message = { from: this.#from, to: { name: '', address: to }, subject, text };
    const problem = await this.#transport.sendMail(message).then(() => undefined, codeOf);
    if (problem !== undefined) throw new Error(`The email could not be sent: ${problem}`);
  }

  /** Signs in to the mail server without sending anything. */
  async check(): Promise<void> {
    const problem = await this.#transport.verify().then(() => undefined, codeOf);
    if (problem !== undefined) throw new Error(`The mail server did not accept the connection: ${problem}`);
  }
}

/** A server's own words can repeat the address or user name, so only the kind of problem is kept. */
function codeOf(error: unknown): string {
  const { code, responseCode } = error as { code?: unknown; responseCode?: unknown };
  return [code, responseCode].filter((part) => typeof part === 'string' || typeof part === 'number').join(' ') || 'unknown problem';
}
