import { createHmac, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnv } from '@carecrew/config';
import { DEMO_CLINIC_ID } from '@carecrew/demo';
import { createClinic } from '@carecrew/office';
import { createRuntime, projectRoot, type Runtime } from '../src/index';

const NUMBER_ID = '100000000000001';
const keys = { CHANNEL_PROVIDER: 'whatsapp', WHATSAPP_ACCESS_TOKEN: 'test-token', WHATSAPP_PHONE_NUMBER_ID: NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID: 'WABA', WHATSAPP_APP_SECRET: 'test-app-secret', WHATSAPP_VERIFY_TOKEN: 'test-verify-token' };
const secrets = { ENCRYPTION_KEY: randomBytes(32).toString('base64'), AUTH_SECRET: 'x'.repeat(40) };
const root = projectRoot(import.meta.dirname);
const PHONE = '911000900001';

let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-whatsapp-'));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

/** Plays WhatsApp for one app. */
async function open(name: string, extra: Record<string, string> = {}) {
  const sent: { to?: string; recipient?: string; text?: { body: string } }[] = [];
  const request: typeof fetch = (_url, init) => {
    sent.push(JSON.parse(init?.body as string) as (typeof sent)[number]);
    return Promise.resolve(Response.json({ messages: [{ id: `wamid.out${sent.length}` }] }));
  };
  const runtime = await createRuntime(parseEnv({ ...secrets, ...keys, DEMO_MODE: 'false', DATA_DIR: join(folder, name), ...extra }), root, { request });
  return { runtime, sent };
}
const payload = (value: object) => Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { metadata: { phone_number_id: NUMBER_ID }, ...value } }] }] }));
const sign = (body: Buffer) => `sha256=${createHmac('sha256', keys.WHATSAPP_APP_SECRET).update(body).digest('hex')}`;
const message = (id: string, text: string, from = PHONE) => payload({ contacts: [{ wa_id: from, profile: { name: 'Demo Patient' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] });
const deliver = async (runtime: Runtime, body: Buffer, signature: string | null = sign(body)) => {
  const { status, work } = await runtime.whatsapp!.receive(body, signature);
  await work();
  return status;
};
const newClinic = { name: 'Second Demo', kind: 'clinic', city: 'Demo City', address: '1 Example Road', phone: '+911000000200', adminName: 'Uma Demo', adminEmail: 'uma@second.example' } as const;

describe('WhatsApp in the running app', () => {
  let app: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    app = await open('real');
  });
  afterAll(() => app.runtime.close());

  it('asks WhatsApp to try again while there is no clinic yet', async () => {
    expect(await deliver(app.runtime, message('wamid.0', 'Hello'))).toBe(503);
  });

  it('answers a patient of the only clinic once, however often WhatsApp repeats the message', async () => {
    const { clinicId } = await createClinic(app.runtime, newClinic);
    const body = message('wamid.1', 'Clinic ka address kya hai?');
    expect(await deliver(app.runtime, body)).toBe(200);
    expect(await deliver(app.runtime, body)).toBe(200);
    expect(app.sent.filter((item) => item.to === `+${PHONE}`)).toHaveLength(1);
    expect(app.sent[0]?.text?.body).toContain('1 Example Road');
    await deliver(app.runtime, payload({ statuses: [{ id: 'wamid.out1', status: 'read', timestamp: '1' }] }));
    expect(await app.runtime.store.forClinic(clinicId).messages.list({ where: { direction: 'outbound' } })).toMatchObject([{ status: 'read' }]);
  });

  it('takes nothing without a valid signature', async () => {
    const body = message('wamid.2', 'chest pain');
    const before = app.sent.length;
    for (const signature of [null, 'sha256=00', sign(message('wamid.2', 'other text'))]) expect(await deliver(app.runtime, body, signature)).toBe(401);
    expect(app.sent).toHaveLength(before);
  });

  it('sends emergency guidance', async () => {
    const before = app.sent.length;
    await deliver(app.runtime, message('wamid.3', 'Papa ko seene mein dard hai aur saans nahi aa rahi', '911000900002'));
    expect(app.sent.slice(before)).toHaveLength(1);
    expect(app.sent.at(-1)?.text?.body).toContain('112');
  });

  it('accepts what it cannot read, so WhatsApp does not repeat it for a week', async () => {
    for (const text of ['not json', '{"hello":1}']) expect(await deliver(app.runtime, Buffer.from(text))).toBe(200);
  });

  it('confirms its address only with the right token', () => {
    const ask = (changes: Record<string, string> = {}) => app.runtime.whatsapp!.answerSetup(new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': keys.WHATSAPP_VERIFY_TOKEN, 'hub.challenge': '1158201444', ...changes }));
    expect(ask()).toBe('1158201444');
    expect(ask({ 'hub.verify_token': 'guess' })).toBeUndefined();
    expect(ask({ 'hub.mode': 'other' })).toBeUndefined();
    expect(ask({ 'hub.challenge': '<script>' })).toBeUndefined();
  });

  it('needs to know the clinic when there are several', async () => {
    const { clinicId } = await createClinic(app.runtime, { ...newClinic, adminEmail: 'second@second.example' });
    expect(await deliver(app.runtime, message('wamid.4', 'Hello'))).toBe(503);
    await app.runtime.close();
    app = await open('real', { WHATSAPP_CLINIC_ID: clinicId });
    expect(await deliver(app.runtime, message('wamid.4', 'Hello'))).toBe(200);
    expect(await app.runtime.store.forClinic(clinicId).patients.list()).toHaveLength(1);
  });
});

describe('a real number in the demo', () => {
  it('answers real people and keeps the invented patients off WhatsApp', async () => {
    const { runtime, sent } = await open('demo', { DEMO_MODE: 'true' });
    try {
      expect(await deliver(runtime, message('wamid.5', 'Clinic ka address kya hai?', '12025550123'))).toBe(200);
      expect(sent.map((item) => item.to)).toEqual(['+12025550123']);
      await runtime.pipeline.receive({ clinicId: DEMO_CLINIC_ID, from: '+911000912345', text: 'Clinic ka address kya hai?', externalId: 'x' });
      expect(sent).toHaveLength(1);
      expect(runtime.connected).toMatchObject({ whatsapp: true, sms: false, email: false });
    } finally {
      await runtime.close();
    }
  }, 60_000);
});
