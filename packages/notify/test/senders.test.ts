import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { SMTPServer } from 'smtp-server';
import { afterEach, describe, expect, it } from 'vitest';
import { Msg91SmsSender, SmtpEmailSender } from '../src/index';

const servers: SMTPServer[] = [];
afterEach(() => Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve())))));

/** A mail server on this computer that keeps what it gets. */
async function mailServer(options: { isPlain?: boolean } = {}) {
  const mails: { to: string[]; raw: string; isSecure: boolean }[] = [];
  const server = new SMTPServer({
    disabledCommands: options.isPlain ? ['STARTTLS'] : [],
    logger: false,
    onAuth: (auth, _session, done) => (auth.password === 'right' ? done(null, { user: auth.username }) : done(new Error('Wrong password for someone@example.com'))),
    onData: (stream, session, done) => {
      void text(stream).then((raw) => {
        mails.push({ to: session.envelope.rcptTo.map((item) => item.address), raw, isSecure: session.secure });
        done();
      });
    },
  });
  servers.push(server);
  server.on('error', () => undefined);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.server.address() as AddressInfo;
  const sender = (extra: { password?: string; trustAnyCertificate?: boolean } = {}) => new SmtpEmailSender({ host: '127.0.0.1', port, user: 'demo', password: 'right', from: 'Demo Clinic <no-reply@example.com>', trustAnyCertificate: true, ...extra });
  return { mails, sender };
}
const mail = { to: 'nurse@demo-clinic.example', subject: 'नया पासवर्ड', text: 'Hello\nhttps://carecrew.example/set-password?token=abc\n' };

describe('email', () => {
  it('sends over an encrypted connection', async () => {
    const { mails, sender } = await mailServer();
    await sender().send(mail);
    expect(mails).toMatchObject([{ to: [mail.to], isSecure: true }]);
    expect(mails[0]?.raw).toContain('From: Demo Clinic <no-reply@example.com>');
    expect(mails[0]?.raw).toContain('=?UTF-8?');
    await expect(sender().check()).resolves.toBeUndefined();
  });
  it('sends nothing when the server offers no encryption, or its certificate is not valid', async () => {
    const plain = await mailServer({ isPlain: true });
    await expect(plain.sender().send(mail)).rejects.toThrow('could not be sent');
    const unsigned = await mailServer();
    await expect(unsigned.sender({ trustAnyCertificate: false }).send(mail)).rejects.toThrow('could not be sent');
    expect([...plain.mails, ...unsigned.mails]).toEqual([]);
  });
  it('says what went wrong without addresses or passwords', async () => {
    const { sender } = await mailServer();
    const error = (await sender({ password: 'wrong-secret' }).check().catch((reason: unknown) => reason)) as Error;
    expect(error.message).toMatch(/EAUTH/);
    expect(error.message).not.toMatch(/someone@example|wrong-secret/);
  });
  it('never sends to a second address hidden in the first', async () => {
    const { mails, sender } = await mailServer();
    await sender().send({ ...mail, to: 'a@demo.example, b@demo.example' }).catch(() => undefined);
    expect(mails.flatMap((item) => item.to)).not.toContain('b@demo.example');
  });
});

describe('SMS', () => {
  function msg91(status: number, body: unknown, reminderTemplateId?: string) {
    const requests: { url: URL; headers: Record<string, string>; body: unknown }[] = [];
    const fake: typeof fetch = (url, init) => {
      requests.push({ url: new URL(url), headers: init?.headers as Record<string, string>, body: JSON.parse(init?.body as string) });
      return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
    };
    return { requests, sender: new Msg91SmsSender({ authKey: 'test-key', codeTemplateId: 'code-template', reminderTemplateId, fetch: fake }) };
  }
  const code = { kind: 'code', to: '+911000000001', text: '123456 is your code', code: '123456' } as const;
  const reminder = { kind: 'reminder', to: '+911000000001', text: 'Reminder', clinic: 'Demo Clinic', time: 'Sat, 5:00 pm', phone: '+911000000000' } as const;

  it('sends our code in the registered wording', async () => {
    const { requests, sender } = msg91(200, { type: 'success', request_id: '1' });
    await sender.send(code);
    expect(`${requests[0]?.url.origin}${requests[0]?.url.pathname}`).toBe('https://control.msg91.com/api/v5/otp');
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toEqual({ template_id: 'code-template', mobile: '911000000001', otp: '123456', otp_expiry: '10' });
    expect(requests[0]?.headers['authkey']).toBe('test-key');
  });
  it('sends a reminder with its values', async () => {
    const { requests, sender } = msg91(200, { type: 'success' }, 'reminder-template');
    await sender.send(reminder);
    expect(requests[0]?.url.pathname).toBe('/api/v5/flow');
    expect(requests[0]?.body).toEqual({ template_id: 'reminder-template', short_url: '0', recipients: [{ mobiles: '911000000001', clinic: 'Demo Clinic', time: 'Sat, 5:00 pm', phone: '+911000000000' }] });
  });
  it.each([
    ['an error inside a good answer', 200, { type: 'error', message: 'Invalid number 911000000001' }],
    ['a wrong key', 401, { type: 'error', message: 'Unauthorized' }],
    ['a page instead of an answer', 502, '<html>'],
  ])('notices %s, and keeps the number and code out of the error', async (_, status, body) => {
    const error = (await msg91(status, body).sender.send(code).catch((reason: unknown) => reason)) as Error;
    expect(error.message).toContain('refused');
    expect(error.message).not.toMatch(/123456|911000000001|test-key/);
  });
  it('needs registered wording for reminders', async () => {
    const { requests, sender } = msg91(200, { type: 'success' });
    await expect(sender.send(reminder)).rejects.toThrow('MSG91_REMINDER_TEMPLATE_ID');
    expect(requests).toHaveLength(0);
  });
});
