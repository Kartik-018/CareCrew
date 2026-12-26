import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ChannelError, checkWhatsApp, ClinicNumberChannel, connectNumber, isFromWhatsApp, readWebhook, SimulatedWhatsAppChannel, WhatsAppCloudChannel, WhatsAppTemplates, type OutgoingText } from '../src/index';

const NUMBER_ID = '100000000000001';
const FROM = '911000000001';
const contacts = [{ profile: { name: 'Demo Patient' }, wa_id: FROM, user_id: 'IN.1000000001' }];
const change = (value: object, field = 'messages') => ({ object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '911000000000', phone_number_id: NUMBER_ID }, ...value } }] }] });
const written = (message: object) => change({ contacts, messages: [{ from: FROM, from_user_id: 'IN.1000000001', id: 'wamid.1', timestamp: '1798200000', ...message }] });
const read = (body: unknown) => readWebhook(body, NUMBER_ID);

/** Plays WhatsApp: gives each answer once, in order, and keeps the requests. */
function graph(...answers: { status?: number; body: unknown }[]) {
  const requests: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  const waits: number[] = [];
  const fake: typeof fetch = (url, init) => {
    requests.push({ url: url as string, method: init?.method ?? '', headers: init?.headers as Record<string, string>, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
    const answer = answers.shift();
    if (!answer) return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve(new Response(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body), { status: answer.status ?? 200 }));
  };
  const options = { accessToken: 'test-token', fetch: fake, wait: (ms: number) => Promise.resolve(void waits.push(ms)) };
  return { requests, waits, options, channel: new WhatsAppCloudChannel({ ...options, phoneNumberId: NUMBER_ID }), templates: new WhatsAppTemplates({ ...options, businessAccountId: 'WABA' }) };
}
const sent = { body: { messaging_product: 'whatsapp', messages: [{ id: 'wamid.out' }] } };
const failure = (code: number, extra: object = {}) => ({ status: 400, body: { error: { message: `(#${code}) Something`, code, ...extra } } });
const text = (extra: Partial<OutgoingText> = {}): OutgoingText => ({ clinicId: 'c1', to: '+911000000001', text: 'Hello', ...extra });

describe('webhook signature', () => {
  const body = Buffer.from(JSON.stringify(written({ type: 'text', text: { body: 'नमस्ते' } })));
  const sign = (secret: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

  it('accepts only the exact body signed with the app secret', () => {
    expect(isFromWhatsApp(body, sign('app-secret'), 'app-secret')).toBe(true);
    expect(isFromWhatsApp(Buffer.concat([body, Buffer.from(' ')]), sign('app-secret'), 'app-secret')).toBe(false);
  });
  it.each([['another secret', sign('other')], ['no signature', null], ['an empty one', ''], ['the wrong kind', 'sha1=abc'], ['one of the right length', `sha256=${'0'.repeat(64)}`]])('refuses %s', (_, signature) => {
    expect(isFromWhatsApp(body, signature, 'app-secret')).toBe(false);
  });
});

describe('reading webhooks', () => {
  it('reads a text message', () => {
    expect(read(written({ type: 'text', text: { body: 'Kal appointment chahiye' } }))).toEqual([
      { kind: 'message', externalId: 'wamid.1', from: '+911000000001', userId: 'IN.1000000001', text: 'Kal appointment chahiye', media: undefined, profileName: 'Demo Patient', sentAt: new Date(1_798_200_000_000).toISOString() },
    ]);
  });
  it('reads someone who hides their number', () => {
    const [event] = read(change({ contacts: [{ profile: { name: 'Demo Two', username: 'demo.two' }, user_id: 'IN.77' }], messages: [{ from_user_id: 'IN.77', id: 'wamid.2', timestamp: '1798200000', type: 'text', text: { body: 'Hi' } }] }));
    expect(event).toMatchObject({ kind: 'message', from: undefined, userId: 'IN.77', profileName: 'Demo Two' });
  });
  it.each([
    ['a button', { type: 'button', button: { text: 'Yes', payload: 'x' } }, 'Yes', undefined],
    ['a reply button', { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: '1', title: '5:00 pm' } } }, '5:00 pm', undefined],
    ['a list choice', { type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: '1', title: 'Dr. Rao' } } }, 'Dr. Rao', undefined],
    ['a photo with words', { type: 'image', image: { id: 'm1', caption: 'Seene mein dard hai' } }, 'Seene mein dard hai', 'image'],
    ['a voice message', { type: 'audio', audio: { id: 'm2', voice: true } }, '', 'audio'],
    ['a contact of someone else', { type: 'contacts', contacts: [{ name: { first_name: 'Demo' }, phones: [{ phone: '+91 10000 00009', wa_id: '911000000009' }] }] }, '', 'contact'],
    ['something new', { type: 'hologram', hologram: {} }, '', 'other'],
    ['something WhatsApp cannot pass on', { type: 'unsupported', errors: [{ code: 131051 }] }, '', 'other'],
  ])('reads %s', (_, message, words, media) => {
    expect(read(written(message))).toMatchObject([{ kind: 'message', text: words, media }]);
  });
  it('takes a number only from its owner', () => {
    const phones = [{ phone: '+91 10000 00009', wa_id: '911000000009' }];
    const hidden = (origin?: string) => change({ messages: [{ from_user_id: 'IN.77', id: 'wamid.3', timestamp: '1798200000', type: 'contacts', contacts: [{ origin, phones }] }] });
    expect(read(hidden('contact_request'))).toEqual([{ kind: 'phone_shared', userId: 'IN.77', phone: '+911000000009' }]);
    expect(read(hidden())).toMatchObject([{ kind: 'message', media: 'contact' }]);
  });
  it('reads delivery updates and their errors', () => {
    const statuses = [
      { id: 'wamid.a', status: 'delivered', timestamp: '1798200000', recipient_id: FROM },
      { id: 'wamid.b', status: 'failed', timestamp: '1798200000', errors: [{ code: 131026, title: 'Message undeliverable' }] },
      { id: 'wamid.c', status: 'something new', timestamp: '1798200000' },
    ];
    expect(read(change({ statuses }))).toEqual([
      { kind: 'status', externalId: 'wamid.a', status: 'delivered', code: undefined },
      { kind: 'status', externalId: 'wamid.b', status: 'failed', code: 131026 },
    ]);
  });
  it('reads a changed number and a template decision', () => {
    expect(read(written({ type: 'system', system: { type: 'user_changed_number', user_id: 'IN.88', previous_user_id: 'IN.1000000001', wa_id: '911000000002' } }))).toEqual([{ kind: 'number_changed', from: '+911000000001', previousUserId: 'IN.1000000001', userId: 'IN.88' }]);
    expect(read(change({ event: 'APPROVED', message_template_name: 'x' }, 'message_template_status_update'))).toEqual([{ kind: 'templates_changed' }]);
  });
  it('leaves out reactions, stickers, other numbers and other subjects', () => {
    expect(read(written({ type: 'reaction', reaction: { emoji: '👍' } }))).toEqual([]);
    expect(read(written({ type: 'sticker', sticker: { id: 'm' } }))).toEqual([]);
    expect(readWebhook(written({ type: 'text', text: { body: 'Hi' } }), 'another-number')).toEqual([]);
    expect(read(change({}, 'account_update'))).toEqual([]);
  });
  it('one broken message does not lose the others', () => {
    const good = { from: FROM, id: 'wamid.9', timestamp: 'soon', type: 'text', text: { body: 'Help' } };
    expect(read(change({ messages: [null, { type: 'text' }, good] }))).toMatchObject([{ kind: 'message', externalId: 'wamid.9', text: 'Help' }]);
    expect(() => read({ hello: 1 })).toThrow();
  });
});

describe('sending', () => {
  it('sends a text to a number', async () => {
    const { channel, requests } = graph(sent);
    expect(await channel.send(text())).toEqual({ externalId: 'wamid.out' });
    expect(requests[0]).toMatchObject({ url: `https://graph.facebook.com/v26.0/${NUMBER_ID}/messages`, method: 'POST', headers: { authorization: 'Bearer test-token' } });
    expect(requests[0]?.body).toEqual({ messaging_product: 'whatsapp', recipient_type: 'individual', to: '+911000000001', type: 'text', text: { body: 'Hello', preview_url: false } });
  });
  it('reaches someone who hides their number, and asks for it with a button', async () => {
    const { channel, requests } = graph(sent);
    await channel.send(text({ to: 'IN.77', asksPhone: true }));
    expect(requests[0]?.body).toMatchObject({ recipient: 'IN.77', type: 'interactive', interactive: { type: 'request_contact_info', body: { text: 'Hello' }, action: { name: 'request_contact_info' } } });
    expect(requests[0]?.body).not.toHaveProperty('to');
  });
  it('sends an approved template with one-line values', async () => {
    const { channel, requests } = graph(sent);
    await channel.send(text({ template: { name: 'appointment_reminder', values: ['Dr. Rao', 'Sat,\n 5:00 pm', '7'], language: 'hinglish', whatsappName: 'appointment_reminder_hinglish_v2' } }));
    expect(requests[0]?.body).toMatchObject({
      type: 'template',
      template: { name: 'appointment_reminder_hinglish_v2', language: { code: 'hi' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Dr. Rao' }, { type: 'text', text: 'Sat, 5:00 pm' }, { type: 'text', text: '7' }] }] },
    });
  });
  it('refuses a template that WhatsApp does not know, and text that is too long', async () => {
    const { channel, requests } = graph(sent);
    await expect(channel.send(text({ template: { name: 'x', values: [], language: 'en' } }))).rejects.toMatchObject({ isTemporary: false });
    await expect(channel.send(text({ text: 'a'.repeat(4_097) }))).rejects.toBeInstanceOf(ChannelError);
    expect(requests).toHaveLength(0);
  });
  it('tries again when WhatsApp is busy', async () => {
    const { channel, requests, waits } = graph(failure(130429), { status: 503, body: '<html>' }, sent);
    expect(await channel.send(text())).toEqual({ externalId: 'wamid.out' });
    expect(requests).toHaveLength(3);
    expect(waits).toEqual([500, 2_000]);
  });
  it('gives up after three tries, and says that later may work', async () => {
    const { channel, requests } = graph(failure(131000), failure(131000), failure(131000), sent);
    await expect(channel.send(text())).rejects.toMatchObject({ isTemporary: true, code: 131000 });
    expect(requests).toHaveLength(3);
    // No answer at all, for example without a network.
    await expect(graph().channel.send(text())).rejects.toMatchObject({ isTemporary: true });
  });
  it('does not repeat a request that cannot work, and keeps numbers and the token out of the error', async () => {
    const { channel, requests } = graph(failure(131026, { error_data: { details: 'Cannot reach 911000000001' } }));
    const error = (await channel.send(text()).catch((reason: unknown) => reason)) as ChannelError;
    expect(error).toMatchObject({ isTemporary: false, code: 131026 });
    expect(error.message).not.toMatch(/911000000001|test-token/);
    expect(requests).toHaveLength(1);
  });
  it('keeps the invented patients of the demo off WhatsApp', async () => {
    const real = new SimulatedWhatsAppChannel();
    const demo = new ClinicNumberChannel(real, () => Promise.resolve('c1'), { isDemo: true });
    await demo.send(text());
    await demo.send(text({ to: '+12025550123' }));
    await demo.send(text({ to: 'IN.77' }));
    await demo.send(text({ to: '+12025550124', clinicId: 'c2' }));
    expect(real.sent.map((message) => message.to)).toEqual(['+12025550123', 'IN.77']);
  });
  it('never sends for another clinic from this number', async () => {
    const real = new SimulatedWhatsAppChannel();
    const channel = new ClinicNumberChannel(real, () => Promise.resolve('c1'), { isDemo: false });
    await channel.send(text());
    await expect(channel.send(text({ clinicId: 'c2' }))).rejects.toMatchObject({ isTemporary: false });
    expect(real.sent).toHaveLength(1);
  });
});

describe('the live check', () => {
  it('reads the number, the webhook and the templates, and sends nothing', async () => {
    const { options, requests } = graph(
      { body: { display_phone_number: '+91 10000 00000', verified_name: 'Demo Clinic', quality_rating: 'GREEN', id: NUMBER_ID } },
      { body: { data: [] } },
      { body: { data: [{ name: 'a_v1', language: 'en', status: 'APPROVED', category: 'UTILITY' }] } },
    );
    expect(await checkWhatsApp({ ...options, phoneNumberId: NUMBER_ID, businessAccountId: 'WABA' })).toEqual({ number: '+91 10000 00000', name: 'Demo Clinic', quality: 'GREEN', hasWebhook: false, templates: { approved: 1, total: 1 } });
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });
  it('explains a wrong token', async () => {
    const wrong = { status: 401, body: { error: { message: 'Invalid OAuth access token', code: 190 } } };
    const { options } = graph(wrong, wrong, wrong);
    await expect(checkWhatsApp({ ...options, phoneNumberId: NUMBER_ID, businessAccountId: 'WABA' })).rejects.toThrow('WhatsApp error 190: Invalid OAuth access token');
  });
});

describe('connecting a number', () => {
  const ids = { phoneNumberId: NUMBER_ID, businessAccountId: 'WABA', pin: '123456' };
  const done = { body: { success: true } };

  it('asks for storage in India before it registers the number', async () => {
    const { options, requests } = graph(done, done, done);
    expect(await connectNumber({ ...options, ...ids })).toEqual({ isStoredInIndia: true });
    expect(requests.map(({ url, body }) => [url.split('/').slice(4).join('/'), body])).toEqual([
      [`${NUMBER_ID}/settings`, { storage_configuration: { status: 'IN_COUNTRY_STORAGE_ENABLED', data_localization_region: 'IN' } }],
      [`${NUMBER_ID}/register`, { messaging_product: 'whatsapp', pin: '123456' }],
      ['WABA/subscribed_apps', undefined],
    ]);
  });
  it('says so when WhatsApp refuses that, as for a number that is already registered', async () => {
    expect(await connectNumber({ ...graph(failure(100), done, done).options, ...ids })).toMatchObject({ isStoredInIndia: false, reason: expect.stringContaining('100') as string });
  });
  it('does not register the number while WhatsApp is busy', async () => {
    const busy = { status: 500, body: { error: { message: 'busy', code: 2 } } };
    const { options, requests } = graph(busy, busy, busy);
    await expect(connectNumber({ ...options, ...ids })).rejects.toMatchObject({ isTemporary: true });
    expect(requests.every(({ url }) => url.endsWith('/settings'))).toBe(true);
  });
});

describe('templates', () => {
  const reminder = { name: 'appointment_reminder', language: 'hinglish', category: 'utility', body: 'Namaste! {{1}} ke saath visit {{2}} ko hai. Please aayein.', examples: ['Dr. Rao', 'Sat, 5:00 pm'] } as const;

  it('gives new wording the next name, so the old wording stays in use', async () => {
    const { templates, requests } = graph({ body: { id: '1', status: 'PENDING', category: 'UTILITY' } }, { body: { id: '2', status: 'APPROVED', category: 'MARKETING' } });
    expect(await templates.submit(reminder)).toEqual({ whatsappName: 'appointment_reminder_hinglish_v1', language: 'hi', status: 'pending', category: 'utility' });
    expect(await templates.submit({ ...reminder, replaces: 'appointment_reminder_hinglish_v1' })).toEqual({ whatsappName: 'appointment_reminder_hinglish_v2', language: 'hi', status: 'approved', category: 'marketing' });
    expect(requests[0]?.body).toEqual({
      name: 'appointment_reminder_hinglish_v1',
      language: 'hi',
      category: 'UTILITY',
      parameter_format: 'positional',
      components: [{ type: 'BODY', text: reminder.body, example: { body_text: [reminder.examples] } }],
    });
  });
  it('skips names that are taken', async () => {
    const { templates } = graph(failure(100, { error_subcode: 2388024 }), { body: { id: '1', status: 'PENDING', category: 'UTILITY' } });
    expect((await templates.submit({ ...reminder, language: 'en' })).whatsappName).toBe('appointment_reminder_v2');
  });
  it('passes on any other refusal', async () => {
    await expect(graph(failure(100)).templates.submit(reminder)).rejects.toMatchObject({ code: 100, isTemporary: false });
  });
  it('lists every page', async () => {
    const item = (name: string, status: string) => ({ name, language: 'en', status, category: 'UTILITY', id: name });
    const { templates, requests } = graph(
      { body: { data: [item('a_v1', 'APPROVED'), item('b_v1', 'PAUSED')], paging: { cursors: { before: 'x', after: 'NEXT' }, next: 'https://graph.facebook.com/…' } } },
      { body: { data: [item('c_v1', 'PENDING')], paging: { cursors: { before: 'x', after: 'y' } } } },
    );
    expect((await templates.list()).map(({ whatsappName, status }) => [whatsappName, status])).toEqual([['a_v1', 'approved'], ['b_v1', 'rejected'], ['c_v1', 'pending']]);
    expect(requests.map(({ url }) => new URL(url).searchParams.get('after'))).toEqual([null, 'NEXT']);
  });
});
