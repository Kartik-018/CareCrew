import { parseArgs } from 'node:util';
import { checkWhatsApp, connectNumber, WhatsAppCloudChannel } from '@carecrew/channels';
import type { Env } from '@carecrew/config';
import { phoneInput } from '@carecrew/core';
import { Msg91SmsSender, SmtpEmailSender } from '@carecrew/notify';
import { CommandError } from './command-error';

/** Says that a real service works, before it is switched on. Each check runs only when its keys are in `.env`. */

const say = (text: string) => console.log(text);

/** The value of each key, or nothing after saying which one is missing. */
function keysOf<Key extends keyof Env>(env: Env, keys: readonly Key[]): { [Name in Key]: NonNullable<Env[Name]> } | undefined {
  const missing = keys.filter((key) => env[key] === undefined);
  if (missing.length === 0) return env as { [Name in Key]: NonNullable<Env[Name]> };
  say(`Skipped: ${missing.join(', ')} not set in .env. CareCrew works without this service. BROWSER_SETUP.md says how to connect it.`);
  return undefined;
}

const receiverOf = (args: string[]): string | undefined => parseArgs({ args, options: { to: { type: 'string' } } }).values.to;
const phoneOf = (args: string[]): string | undefined => {
  const to = receiverOf(args);
  if (to === undefined) return undefined;
  const phone = phoneInput.safeParse(to);
  if (!phone.success) throw new CommandError('--to needs a phone number with 10 digits, or one that starts with a country code such as +91.');
  return phone.data;
};
const switchOn = (isOn: boolean, setting: string) => say(isOn ? 'It is switched on.' : `Set ${setting} in .env to switch it on.`);

export async function checkWhatsAppKeys(env: Env, args: string[]): Promise<void> {
  const keys = keysOf(env, ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'] as const);
  if (!keys) return;
  const options = { accessToken: keys.WHATSAPP_ACCESS_TOKEN, phoneNumberId: keys.WHATSAPP_PHONE_NUMBER_ID };
  const { number, name, quality, hasWebhook, templates } = await checkWhatsApp({ ...options, businessAccountId: keys.WHATSAPP_BUSINESS_ACCOUNT_ID });
  say(`WhatsApp works: ${number}${name ? ` (${name})` : ''}, quality ${quality?.toLowerCase() ?? 'unknown'}.`);
  say(`Templates: ${templates.approved} of ${templates.total} approved.`);
  if (!hasWebhook) say('No app is subscribed to this account yet, so patient messages would not arrive. See the webhook step in BROWSER_SETUP.md.');
  if (!env.APP_URL.startsWith('https://')) say(`WhatsApp can only reach a public https address, and APP_URL is ${env.APP_URL}.`);
  else if (env.CHANNEL_PROVIDER === 'whatsapp') say((await isWebhookOurs(env.APP_URL, keys.WHATSAPP_VERIFY_TOKEN)) ? 'The webhook address answers.' : `The webhook address ${env.APP_URL}/api/whatsapp did not answer as expected. Is the app running there?`);
  const to = phoneOf(args);
  if (to) {
    await new WhatsAppCloudChannel(options).send({ clinicId: '', to, text: 'This is a test message from CareCrew.' });
    say('A test message is on its way. It only arrives if that person wrote to this number in the last 24 hours.');
  }
  switchOn(env.CHANNEL_PROVIDER === 'whatsapp', 'CHANNEL_PROVIDER=whatsapp');
}

/** Registers the clinic's own number with WhatsApp. Needed once, before its first message. */
export async function connectWhatsAppNumber(env: Env, args: string[]): Promise<void> {
  const keys = keysOf(env, ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID'] as const);
  if (!keys) return;
  const { pin = '' } = parseArgs({ args, options: { pin: { type: 'string' } } }).values;
  if (!/^\d{6}$/.test(pin)) throw new CommandError('Add --pin and 6 digits that you choose. WhatsApp asks for them if this number is ever set up again, so write them down.');
  const { isStoredInIndia, reason } = await connectNumber({ accessToken: keys.WHATSAPP_ACCESS_TOKEN, phoneNumberId: keys.WHATSAPP_PHONE_NUMBER_ID, businessAccountId: keys.WHATSAPP_BUSINESS_ACCOUNT_ID, pin });
  say('The number is registered, and its messages go to your app.');
  say(isStoredInIndia ? 'WhatsApp keeps the messages in India.' : `WhatsApp did not agree to keep the messages in India (${reason}). That is normal for a test number. For the clinic's own number, see BROWSER_SETUP.md.`);
}

async function isWebhookOurs(appUrl: string, token: string): Promise<boolean> {
  const url = new URL('/api/whatsapp', appUrl);
  url.search = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': 'carecrew-check' }).toString();
  const answer = await fetch(url, { signal: AbortSignal.timeout(10_000) }).then((response) => response.text(), () => '');
  return answer === 'carecrew-check';
}

export async function checkEmail(env: Env, args: string[]): Promise<void> {
  const keys = keysOf(env, ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM'] as const);
  if (!keys) return;
  const sender = new SmtpEmailSender({ host: keys.SMTP_HOST, port: keys.SMTP_PORT, user: keys.SMTP_USER, password: keys.SMTP_PASSWORD, from: keys.EMAIL_FROM });
  await sender.check();
  say('The mail server accepts the sign-in.');
  const to = receiverOf(args);
  if (to) await sender.send({ to, subject: 'CareCrew test', text: 'This is a test email from CareCrew.' });
  say(to ? 'A test email is on its way.' : 'Add --to and an email address to send a test email.');
  switchOn(env.EMAIL_PROVIDER === 'smtp', 'EMAIL_PROVIDER=smtp');
}

export async function checkSms(env: Env, args: string[]): Promise<void> {
  const keys = keysOf(env, ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] as const);
  if (!keys) return;
  const to = phoneOf(args);
  if (!to) return say('The keys are set. MSG91 can only be checked with a real SMS: add --to and your own phone number. It costs one SMS.');
  await new Msg91SmsSender({ authKey: keys.MSG91_AUTH_KEY, codeTemplateId: keys.MSG91_TEMPLATE_ID }).send({ kind: 'code', to, code: '123456', text: '' });
  say('MSG91 accepted a test code, 123456. It should arrive within a minute.');
  switchOn(env.SMS_PROVIDER === 'msg91', 'SMS_PROVIDER=msg91');
}
