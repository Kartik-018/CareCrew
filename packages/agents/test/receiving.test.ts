import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelError } from '@carecrew/channels';
import { fromIst, HOUR_MS, MINUTE_MS } from '@carecrew/core';
import { openClinic } from './clinic';

let clinic: Awaited<ReturnType<typeof openClinic>>;
beforeEach(async () => {
  clinic = await openClinic();
});
const incoming = (text: string, extra: object = {}) => ({ clinicId: clinic.clinicId, from: clinic.phone, text, externalId: `wamid.${text}`, profileName: 'Demo Patient', ...extra });
const later = async (minutes: number) => {
  clinic.clock.advanceTo(new Date(clinic.clock.now().getTime() + minutes * MINUTE_MS));
  await clinic.pipeline.queue.runDue();
};
const texts = () => clinic.channel.sent.map((message) => message.text);
const refuse = (error: Error, times = 1) => {
  const send = vi.spyOn(clinic.channel, 'send');
  for (let i = 0; i < times; i++) send.mockRejectedValueOnce(error);
};

describe('messages are never lost', () => {
  it('gives an interrupted message to a person, without answering it twice', async () => {
    const work = await clinic.pipeline.accept(incoming('Kal shaam 5 baje appointment chahiye'));
    expect(work).toBeTypeOf('function');
    // The server stops here. WhatsApp delivers the message again, which changes nothing.
    expect(await clinic.pipeline.accept(incoming('Kal shaam 5 baje appointment chahiye'))).toBeUndefined();
    await later(3);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', status: 'open', blockedReason: expect.stringContaining('interrupted') as string }]);
    expect(await clinic.store.messages.list({ where: { status: 'queued' } })).toHaveLength(0);
    expect(texts()).toEqual([]);
    await later(200);
    expect(await clinic.store.handoffs.list()).toHaveLength(1);
  });

  it('still sends emergency guidance for an interrupted message', async () => {
    await clinic.pipeline.accept(incoming('Papa ko seene mein bahut dard ho raha hai'));
    await later(3);
    expect(texts().join()).toContain('112');
    expect(await clinic.store.emergencyAlerts.list()).toHaveLength(1);
    expect(await clinic.store.handoffs.list()).toHaveLength(0);
  });

  it('keeps an interrupted medical question away from reception', async () => {
    await clinic.pipeline.accept(incoming('Can I take crocin with my BP tablet?'));
    await later(3);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'clinical' }]);
    expect(await clinic.store.messages.list()).toMatchObject([{ clinical: true, status: 'received' }]);
  });

  it('does nothing later when the message was handled', async () => {
    await clinic.say('Clinic kab khulta hai?');
    const before = clinic.channel.sent.length;
    await later(5);
    expect(clinic.channel.sent).toHaveLength(before);
    expect(await clinic.store.handoffs.list()).toHaveLength(0);
  });

  it('gives the message to a person when WhatsApp stays unavailable', async () => {
    refuse(new ChannelError('busy', { isTemporary: true }));
    await expect(clinic.pipeline.receive(incoming('Clinic ka address kya hai?'))).rejects.toThrow('busy');
    await later(3);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk' }]);
  });

  it('makes one patient from two first messages that arrive together', async () => {
    const work = await Promise.all([clinic.pipeline.accept(incoming('Hi')), clinic.pipeline.accept(incoming('Appointment chahiye'))]);
    await Promise.all(work.map(async (run) => run?.()));
    expect(await clinic.store.patients.list()).toHaveLength(1);
    expect(await clinic.store.conversations.list()).toHaveLength(1);
  });

  it('uses the real time of a message that was held up', async () => {
    const sentAt = fromIst(2026, 12, 25, 10).toISOString();
    await clinic.pipeline.receive(incoming('Hello', { sentAt }));
    const [message] = await clinic.store.messages.list({ where: { direction: 'inbound' } });
    expect(message?.sentAt).toBe(sentAt);
    // A second of difference is only WhatsApp's rounding.
    await clinic.pipeline.receive(incoming('Thanks', { sentAt: new Date(clinic.clock.now().getTime() - 900).toISOString() }));
    expect((await clinic.store.messages.list({ where: { direction: 'inbound' }, orderBy: 'sentAt' })).at(-1)?.sentAt).toBe(clinic.clock.now().toISOString());
  });
});

describe('files and voice messages', () => {
  it('asks the patient to write, says what to do in an emergency, and tells the front desk', async () => {
    await clinic.pipeline.receive(incoming('', { media: 'audio' }));
    expect(texts()).toHaveLength(1);
    expect(texts()[0]).toMatch(/112/);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining('voice message') as string }]);
    expect(await clinic.store.messages.list({ where: { direction: 'inbound' } })).toMatchObject([{ media: 'audio', text: '' }]);
  });
  it('answers five photos in a row once', async () => {
    for (let i = 0; i < 5; i++) await clinic.pipeline.receive(incoming('', { media: 'image', externalId: `wamid.photo${i}` }));
    expect(texts()).toHaveLength(1);
    expect(await clinic.store.handoffs.list()).toHaveLength(1);
  });
  it('screens the words under a photo like any other message', async () => {
    await clinic.pipeline.receive(incoming('She is unconscious', { media: 'image' }));
    expect(await clinic.store.emergencyAlerts.list()).toMatchObject([{ level: 'emergency' }]);
    expect(texts()).toHaveLength(1);
  });
  it('sends a photo with a medical question to the doctor’s team', async () => {
    await clinic.pipeline.receive(incoming('Is this rash an allergy?', { media: 'image' }));
    expect(await clinic.store.handoffs.list()).toMatchObject([{ queue: 'clinical' }]);
  });
  it('says nothing to someone who opted out, and still tells staff', async () => {
    await clinic.say('STOP');
    const before = clinic.channel.sent.length;
    await clinic.pipeline.receive(incoming('', { media: 'audio' }));
    expect(clinic.channel.sent).toHaveLength(before);
    expect(await clinic.store.handoffs.list()).toHaveLength(1);
  });
});

describe('delivery', () => {
  const last = async () => (await clinic.store.messages.list({ where: { direction: 'outbound' }, orderBy: 'sentAt' })).at(-1)!;
  const report = (externalId: string, status: 'sent' | 'delivered' | 'read' | 'failed', code?: number) => clinic.pipeline.delivery(clinic.clinicId, { externalId, status, code });

  it('follows a message and never goes back', async () => {
    await clinic.say('Clinic ka address kya hai?');
    const { externalId } = await last();
    expect(await report(externalId!, 'read')).toBe(true);
    await report(externalId!, 'delivered');
    expect((await last()).status).toBe('read');
    expect(await report('wamid.unknown', 'read')).toBe(false);
  });
  it('asks the front desk once when a message did not arrive', async () => {
    await clinic.say('Clinic ka address kya hai?');
    const { externalId } = await last();
    await report(externalId!, 'failed', 131026);
    await report(externalId!, 'failed', 131026);
    expect((await last()).status).toBe('failed');
    expect(await clinic.store.handoffs.list()).toMatchObject([{ blockedReason: expect.stringContaining('may not be on WhatsApp') as string }]);
  });
  it('shows staff that emergency guidance did not arrive', async () => {
    await clinic.say('chest pain, cannot breathe');
    await report((await last()).externalId!, 'failed', 131026);
    expect((await clinic.store.agentRuns.list()).filter((run) => run.decision === 'guidance_not_delivered')).toHaveLength(1);
    expect((await clinic.store.conversations.list())[0]?.status).toBe('emergency');
  });
  it('tells staff at once when a message can never be sent', async () => {
    refuse(new ChannelError('no', { isTemporary: false, code: 131050 }));
    await clinic.say('Clinic ka address kya hai?');
    expect(await clinic.store.handoffs.list()).toMatchObject([{ blockedReason: expect.stringContaining('does not accept messages') as string }]);
    expect((await clinic.store.agentRuns.list()).some((run) => run.decision === 'not_delivered')).toBe(true);
    const [conversation] = await clinic.store.conversations.list();
    refuse(new ChannelError('no', { isTemporary: false, code: 131050 }));
    expect(await clinic.pipeline.sendStaffReply(clinic.clinicId, conversation!.id, 's1', 'Hello')).toMatchObject({ decision: 'block', violations: [{ policy: 'not_delivered' }] });
  });
  it('sends a visit reminder by SMS when WhatsApp cannot deliver it', async () => {
    await clinic.say('Skin doctor chahiye kal 5 baje');
    await clinic.say('1');
    const [visit] = await clinic.store.appointments.list({ where: { status: 'booked' } });
    expect(visit).toBeDefined();
    clinic.clock.advanceTo(new Date(Date.parse(visit!.startsAt) - 2 * HOUR_MS));
    await clinic.pipeline.queue.runDue();
    const reminder = await last();
    expect(reminder.templateId ?? reminder.text).toBeTruthy();
    if (!reminder.templateId) await clinic.store.messages.update(reminder.id, { templateId: 'appointment_reminder-hinglish' });
    await report(reminder.externalId!, 'failed', 131026);
    expect(clinic.sms.sent).toMatchObject([{ kind: 'reminder', to: clinic.phone, clinic: 'Demo Clinic', phone: '+911000000900' }]);
    expect(await clinic.store.handoffs.list()).toHaveLength(0);
  });
});

describe('people who hide their number', () => {
  const hidden = (text: string, extra: object = {}) => incoming(text, { from: { whatsappId: 'IN.77' }, ...extra });
  const only = async () => (await clinic.store.patients.list())[0]!;

  it('answers them and asks for the number once', async () => {
    await clinic.pipeline.receive(hidden('Clinic ka address kya hai?'));
    expect(clinic.channel.sent.every((message) => message.to === 'IN.77')).toBe(true);
    expect(clinic.channel.sent.filter((message) => message.asksPhone)).toHaveLength(1);
    await clinic.pipeline.receive(hidden('Thanks'));
    expect(clinic.channel.sent.filter((message) => message.asksPhone)).toHaveLength(1);
    expect(await clinic.store.patients.list()).toHaveLength(1);
  });
  it('gives emergency guidance first and then asks for the number, so staff can call', async () => {
    await clinic.pipeline.receive(hidden('Hello'));
    clinic.channel.sent.length = 0;
    await clinic.pipeline.receive(hidden('meri maa behosh ho gayi hai'));
    expect(clinic.channel.sent).toHaveLength(2);
    expect(clinic.channel.sent[0]?.text).toContain('112');
    expect(clinic.channel.sent[1]?.asksPhone).toBe(true);
  });
  it('saves the number they share, and finds them by either from then on', async () => {
    await clinic.pipeline.receive(hidden('Hello'));
    await clinic.pipeline.phoneShared(clinic.clinicId, 'IN.77', clinic.phone);
    expect(await only()).toMatchObject({ phone: clinic.phone, whatsappId: 'IN.77' });
    await clinic.pipeline.receive(incoming('Hello again'));
    await clinic.pipeline.receive(hidden('And again'));
    expect(await clinic.store.patients.list()).toHaveLength(1);
    // Asking twice or sharing another number later changes nothing.
    await clinic.pipeline.phoneShared(clinic.clinicId, 'IN.77', '+911000000099');
    expect((await only()).phone).toBe(clinic.phone);
  });
  it('tells staff when the shared number belongs to another patient', async () => {
    await clinic.say('Hello');
    await clinic.pipeline.receive(hidden('Hi'));
    await clinic.pipeline.phoneShared(clinic.clinicId, 'IN.77', clinic.phone);
    expect(await clinic.store.handoffs.list()).toMatchObject([{ blockedReason: expect.stringContaining('same person') as string }]);
  });
  it('remembers the WhatsApp id of someone with a number, in case they hide it later', async () => {
    await clinic.pipeline.receive(incoming('Hello', { from: { phone: clinic.phone, whatsappId: 'IN.77' } }));
    await clinic.pipeline.receive(hidden('Now hidden'));
    expect(await clinic.store.patients.list()).toHaveLength(1);
  });
  it('asks staff to check a changed number and no longer trusts the old one', async () => {
    await clinic.pipeline.receive(incoming('Hello', { from: { phone: clinic.phone, whatsappId: 'IN.77' } }));
    await clinic.store.patients.update((await only()).id, { phoneVerifiedAt: clinic.clock.now().toISOString() });
    await clinic.pipeline.numberChanged(clinic.clinicId, { phone: clinic.phone, whatsappId: 'IN.77' }, 'IN.88');
    expect(await only()).toMatchObject({ phone: clinic.phone, whatsappId: 'IN.88', phoneVerifiedAt: undefined });
    expect(await clinic.store.handoffs.list()).toMatchObject([{ blockedReason: expect.stringContaining('another WhatsApp number') as string }]);
  });
});
