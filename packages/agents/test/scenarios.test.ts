import { describe, expect, it, vi } from 'vitest';
import { fromIst, HOUR_MS, istDateKey, toIst } from '@carecrew/core';
import { ToolRunner, wording } from '../src/index';
import { PLAIN_WORDS } from '../../safety/test/emergency-messages';
import { openClinic } from './clinic';

describe('scenario 1: booking in Hinglish', () => {
  it('goes from the first message to a confirmed visit and both reminders', async () => {
    const { say, store, pipeline, clock, channel } = await openClinic();
    const [offer] = await say('Kal shaam skin doctor ka appointment chahiye');
    expect(offer).toMatch(/Dr\. Anika Rao[\s\S]*1\. [\s\S]*3\. /);
    const [confirmation] = await say('2');
    expect(confirmation).toMatch(/confirm hai\. Token 1/);

    const [visit] = await store.appointments.list();
    expect(istDateKey(new Date(visit!.startsAt))).toBe('2026-12-26');
    expect(toIst(new Date(visit!.startsAt))).toMatchObject({ hour: 17, minute: 15 });
    expect(await store.conversations.list()).toMatchObject([{ status: 'booked', pending: undefined }]);

    const before = channel.sent.length;
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 26, 17));
    const reminders = channel.sent.slice(before);
    // It is already 6 pm the day before, so only the reminder two hours before the visit is left.
    expect(reminders.map((message) => message.text)).toEqual([expect.stringContaining('Reminder')]);
  });

  it('books in Hindi without needing staff', async () => {
    const { say, store } = await openClinic();
    await store.doctors.update('d2', { speciality: 'Paediatrics' });
    expect((await say('मुझे बच्चों के डॉक्टर से मिलना है'))[0]).toMatch(/Kulkarni[\s\S]*1\. /);
    expect((await say('2'))[0]).toContain('पक्का');
    expect(await store.handoffs.list()).toEqual([]);
  });

  it('offers the next open day when the doctor is away on the day asked for', async () => {
    const { say, store } = await openClinic();
    await store.doctors.update('d1', { leaveDays: ['2026-12-26', '2026-12-27'] });
    expect((await say('Kal shaam skin doctor ka appointment chahiye'))[0]).toMatch(/slot nahi hai[\s\S]*1\. Mon, 28 Dec/);
    expect((await say('1'))[0]).toContain('Mon, 28 Dec');
  });

  it('sends both reminders when the visit is further away', async () => {
    const { say, pipeline, clock, channel } = await openClinic();
    await say('monday evening dermatologist appointment');
    await say('1');
    const before = channel.sent.length;
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 28, 18));
    expect(channel.sent.slice(before)).toHaveLength(2);
    // More than 24 hours after the patient wrote, only a template may be used.
    expect(channel.sent.slice(before).every((message) => message.template?.name === 'appointment_reminder')).toBe(true);
  });

  it('reschedules and cancels, and drops reminders for the old time', async () => {
    const { say, store, pipeline, clock, channel } = await openClinic();
    await say('kal shaam skin doctor ka appointment chahiye');
    await say('1');
    await say('appointment ka time badal do monday shaam');
    await say('1');
    expect((await store.appointments.list()).map((visit) => visit.status).sort()).toEqual(['booked', 'cancelled']);
    expect((await say('appointment cancel karna hai'))[0]).toContain('cancel');
    const before = channel.sent.length;
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 29));
    expect(channel.sent).toHaveLength(before);
  });

  it('offers other times when the chosen one has just been taken', async () => {
    const { say, store } = await openClinic();
    await say('kal shaam skin doctor ka appointment chahiye', '+911000000001');
    await say('kal shaam skin doctor ka appointment chahiye', '+911000000002');
    await say('1', '+911000000001');
    expect((await say('1', '+911000000002'))[0]).toMatch(/book ho gaya[\s\S]*1\. /);
    expect(await store.appointments.list()).toHaveLength(1);
  });
});

describe('scenario 2: medical question', () => {
  it('gives no advice, reaches the clinical inbox, and sends the doctor reply as written', async () => {
    const { say, store, pipeline, clinicId, channel } = await openClinic();
    const replies = await say('mujhe 3 din se bukhar hai, crocin le lu kya?');
    // A word list cannot know every emergency, so the reply always says what to do in one.
    expect(replies).toEqual(['Maine yeh doctor ki team ko bhej diya hai; woh aapse contact karenge. Agar yeh emergency ho sakti hai, to abhi 112 par call karein.']);
    const [handoff] = await store.handoffs.list();
    expect(handoff).toMatchObject({ queue: 'clinical', status: 'open' });
    const answer = 'Please come in today. Bring your earlier prescription, 500 mg strip bhi.';
    await pipeline.sendStaffReply(clinicId, handoff!.conversationId, 's1', answer);
    expect(channel.sent.at(-1)?.text).toBe(answer);
  });

  it('sends anything it does not understand to staff', async () => {
    const { say, store } = await openClinic();
    await say('my knee makes a clicking sound when I climb stairs');
    expect(await store.handoffs.list()).toMatchObject([{ queue: 'front_desk', status: 'open' }]);
  });
});

describe('scenarios 3 and 4: emergencies', () => {
  it('gives 112 at once, alerts staff and pauses the other agents', async () => {
    const { say, store, pipeline } = await openClinic();
    const alerted = vi.fn();
    pipeline.events.on('emergency', alerted);
    await say('kal shaam skin doctor ka appointment chahiye');
    const replies = await say('papa ko seene me dard hai aur saans nahi aa rahi');
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatch(/112[\s\S]*108/);
    expect(alerted).toHaveBeenCalledOnce();
    expect(await store.emergencyAlerts.list()).toMatchObject([{ status: 'active', level: 'emergency' }]);
    // The paused agents must not answer, not even with the slots offered before.
    expect(await say('1')).toEqual([]);
    expect(await store.appointments.list()).toEqual([]);
    expect((await store.conversations.list())[0]).toMatchObject({ status: 'emergency' });
  });

  it('adds Tele-MANAS for self-harm', async () => {
    const { say, store } = await openClinic();
    const [reply] = await say('mujhe jeena nahi hai');
    expect(reply).toMatch(/112/);
    expect(reply).toMatch(/14416[\s\S]*1-800-891-4416/);
    expect(await store.emergencyAlerts.list()).toMatchObject([{ categories: ['self_harm'] }]);
  });

  it('still answers and alerts if the patient opted out or the channel is down', async () => {
    const { say, store, channel } = await openClinic();
    await say('STOP');
    expect((await say('chest pain'))[0]).toContain('112');
    channel.failNext = 1;
    await say('chest pain', '+911000000002');
    expect(await store.emergencyAlerts.list()).toHaveLength(2);
    expect((await store.agentRuns.list()).map((run) => run.decision)).toContain('guidance_not_delivered');
  });

  it('tells staff gently about a settled past event without alarming the patient', async () => {
    const { say, store } = await openClinic();
    // The patient gets the same reply as for any medical question, and the agents stay on.
    expect(await say('chest pain last year, now fine')).toEqual([wording.sharedWithDoctor.en()]);
    expect(await store.emergencyAlerts.list()).toMatchObject([{ level: 'gentle' }]);
    const [conversation] = await store.conversations.list({});
    expect(conversation).toMatchObject({ status: 'needs_staff' });
    expect(conversation?.agentsPausedAt).toBeUndefined();
  });
});

describe('scenario 6: 24-hour window and STOP', () => {
  it('blocks free text after 24 hours, even from staff', async () => {
    const { say, store, clock, pipeline, clinicId } = await openClinic();
    await say('hi');
    clock.advanceBy(24 * HOUR_MS);
    const [conversation] = await store.conversations.list();
    const verdict = await pipeline.sendStaffReply(clinicId, conversation!.id, 's1', 'Hello again');
    expect(verdict).toMatchObject({ decision: 'block', violations: [{ policy: 'outside_reply_window' }] });
  });

  it('confirms STOP once and then sends nothing, including reminders, until START', async () => {
    const { say, store, pipeline, clock, channel, patient } = await openClinic();
    await say('monday evening dermatologist appointment');
    await say('1');
    expect(await say('STOP')).toHaveLength(1);
    expect((await patient()).optedOutAt).toBeDefined();
    const before = channel.sent.length;
    await say('hello');
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 29));
    expect(channel.sent).toHaveLength(before);
    expect((await store.consents.list({ where: { purpose: 'care' } })).some((consent) => !consent.granted)).toBe(true);
    clock.advanceBy(1);
    expect(await say('START')).toHaveLength(1);
    expect((await patient()).optedOutAt).toBeUndefined();
  });
});

describe('medical messages in everyday words', () => {
  it.each(PLAIN_WORDS)('"%s" goes to a person, and the reply says what to do in an emergency', async (message) => {
    const { say, store } = await openClinic();
    expect((await say(message)).join()).toContain('112');
    const [people, alerts] = [await store.handoffs.list(), await store.emergencyAlerts.list()];
    expect(people.length + alerts.length).toBeGreaterThan(0);
  });

  it('does not end the messages of somebody in pain', async () => {
    const { say, patient } = await openClinic();
    for (const message of ['please make it stop', 'it wont stop', 'can i stop now']) await say(message);
    expect((await patient()).optedOutAt).toBeUndefined();
    await say('stop spamming me with these messages, you people');
    expect((await patient()).optedOutAt).toBeDefined();
  });
});

describe('scenario 8: discount', () => {
  it('is never sent without staff approval', async () => {
    const { say, store, pipeline, clinicId, channel } = await openClinic();
    // The patient hears that a person will answer, and nothing about a discount.
    expect(await say('discount milega kya')).toEqual([wording.sharedWithStaff.hinglish()]);
    expect(channel.sent.some(({ text }) => /discount/i.test(text))).toBe(false);
    const [approval] = await store.approvals.list();
    expect(approval).toMatchObject({ status: 'pending', violations: [{ policy: 'discount_needs_staff' }] });
    await pipeline.approve(clinicId, approval!.id, 's1');
    expect(channel.sent.at(-1)?.text).toBe(approval!.draft);
    await expect(pipeline.approve(clinicId, approval!.id, 's1')).rejects.toThrow(/already/);
  });
});

describe('pipeline rules', () => {
  it('asks staff to follow up when a reminder cannot be sent', async () => {
    const { say, store, pipeline, clock } = await openClinic();
    await say('monday evening dermatologist appointment');
    await say('1');
    await store.templates.update('appointment_reminder-hinglish', { approval: 'pending' });
    await store.templates.update('appointment_reminder-en', { approval: 'pending' });
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 28, 18));
    const [first] = await store.handoffs.list();
    expect(first).toMatchObject({ queue: 'front_desk', blockedReason: expect.stringContaining('not approved') as string });
  });

  it('ignores a repeated delivery of the same message', async () => {
    const { pipeline, channel, clinicId, phone } = await openClinic();
    const message = { clinicId, from: phone, text: 'hi', externalId: 'same' };
    await pipeline.receive(message);
    await pipeline.receive(message);
    expect(channel.sent).toHaveLength(1);
  });

  it('keeps patient details out of the agent log', async () => {
    const { say, store } = await openClinic();
    await say('Demo here, call me on 98765 43210 for appointment');
    const log = JSON.stringify(await store.agentRuns.list());
    expect(log).not.toMatch(/98765|Demo here/);
  });

  it('refuses a tool that an agent is not allowed to use', async () => {
    const { store, services, pipeline, clinicId } = await openClinic();
    const runner = new ToolRunner('front_desk', { clinicId, patientId: 'p1', conversationId: 'v1', store, services, queue: pipeline.queue });
    await expect(runner.use('cancelAppointment', { appointmentId: 'a1' })).rejects.toThrow(/may not use/);
    expect(runner.calls).toEqual([{ name: 'cancelAppointment', ok: false }]);
  });

  it('answers front-desk questions from clinic records', async () => {
    const { say } = await openClinic();
    expect((await say('clinic ka address bhejo'))[0]).toContain('1 Example Road');
    expect((await say('dermatologist ki fees kitni hai'))[0]).toMatch(/Anika Rao.*600/);
    expect((await say('What are your timings on Sunday?'))[0]).toBe('Demo Clinic timings:\nSunday: 9:00 am - 8:00 pm');
  });
});
