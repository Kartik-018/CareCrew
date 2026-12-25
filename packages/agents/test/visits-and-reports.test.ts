import { describe, expect, it, vi } from 'vitest';
import { DAY_MS, fromIst, HOUR_MS, MINUTE_MS } from '@carecrew/core';
import { findLink, ToolRunner } from '../src/index';
import { openClinic } from './clinic';

type Opened = Awaited<ReturnType<typeof openClinic>>;

/** A patient who has written once, with a date of birth on record and one report ready. */
async function withReport() {
  const clinic = await openClinic();
  await clinic.say('hello');
  const patient = await clinic.patient();
  await clinic.store.patients.update(patient.id, { dateOfBirth: '1990-08-15' });
  await clinic.store.reports.insert({ ...clinic.stamp, id: 'r1', patientId: patient.id, title: 'HIV test', status: 'ready', fileKey: 'f1' });
  return clinic;
}
const wrongCode = (code: string) => (code === '111111' ? '222222' : '111111');
const linkIn = (text: string | undefined) => /https:\/\/\S+/.exec(text ?? '')?.[0] ?? '';

describe('scenario 5: report delivery', () => {
  it('announces the report without naming the test, checks identity, then shares a link that expires', async () => {
    const { pipeline, clinicId, say, code, store, channel, services, clock } = await withReport();
    await pipeline.outreach.reportReady(clinicId, 'r1');
    expect(channel.sent.at(-1)?.text).toMatch(/report .*ready/i);
    expect(channel.sent.at(-1)?.text).not.toMatch(/hiv|https/i);

    expect((await say('REPORT'))[0]).toMatch(/6-digit code/);
    expect((await say(code()))[0]).toMatch(/date of birth/);
    expect(await store.links.list()).toEqual([]);
    const [shared] = await say('15-08-1990');
    const token = linkIn(shared).split('/r/')[1] ?? '';
    expect(await findLink(services, token, 'report')).toMatchObject({ link: { targetId: 'r1' } });
    expect(await findLink(services, token, 'payment')).toBeUndefined();
    expect(await findLink(services, `${token.slice(0, -1)}${token.endsWith('0') ? '1' : '0'}`, 'report')).toBeUndefined();
    expect(await store.reports.get('r1')).toMatchObject({ status: 'shared' });

    const [answer] = await say('is my sugar 180 normal?');
    expect(answer).toContain("doctor's team");
    expect(await store.handoffs.list({ where: { queue: 'clinical' } })).toHaveLength(1);
    clock.advanceBy(DAY_MS);
    expect(await findLink(services, token, 'report')).toBeUndefined();
  });

  it('keeps the secret part of the link and the code out of the store and the log', async () => {
    const { say, code, store } = await withReport();
    await say('REPORT');
    const secret = code();
    await say(secret);
    const [shared] = await say('15 aug 1990');
    const saved = JSON.stringify([await store.links.list(), await store.conversations.list(), await store.agentRuns.list()]);
    expect(saved).not.toContain(linkIn(shared).split('.').at(-1));
    expect(saved).not.toContain(secret);
    expect(saved).not.toMatch(/15 aug 1990|1990-08-15/);
  });

  it('locks the check after three wrong answers, even with new codes, and asks staff to help', async () => {
    const { say, code, store } = await withReport();
    await say('REPORT');
    expect((await say(wrongCode(code())))[0]).toMatch(/does not match/);
    await say('REPORT');
    expect((await say(wrongCode(code())))[0]).toMatch(/does not match/);
    await say(code());
    expect((await say('16-08-1990'))[0]).toMatch(/member of our team/);
    expect(await store.handoffs.list()).toMatchObject([{ queue: 'front_desk', blockedReason: expect.stringContaining('could not be confirmed') as string }]);
    // The right answers do not help until the lock ends.
    expect((await say('REPORT'))[0]).toMatch(/member of our team/);
    expect(await store.links.list()).toEqual([]);
  });

  it('sends a new code when the old one has expired', async () => {
    const { say, code, clock, sms } = await withReport();
    await say('REPORT');
    const old = code();
    clock.advanceBy(11 * MINUTE_MS);
    expect((await say(old))[0]).toMatch(/expired/);
    expect(sms.sent).toHaveLength(2);
  });

  it('refuses to create a link for an agent that skips the identity check', async () => {
    const { store, services, pipeline, clinicId, patient } = await withReport();
    const [conversation] = await store.conversations.list();
    const tools = new ToolRunner('reports', { clinicId, patientId: (await patient()).id, conversationId: conversation!.id, store, services, queue: pipeline.queue });
    await expect(tools.use('shareReportLink', { reportId: 'r1' })).rejects.toThrow(/not confirmed/);
  });

  it('asks staff when there is no date of birth to check, and says when a report is not ready', async () => {
    const { say, store, patient } = await withReport();
    await store.patients.update((await patient()).id, { dateOfBirth: undefined });
    expect((await say('REPORT'))[0]).toMatch(/member of our team/);
    await store.reports.update('r1', { status: 'processing' });
    expect((await say('REPORT'))[0]).toMatch(/not ready yet/);
  });
});

/** Books the first offered time and returns the visit. */
async function book({ say, store, clock }: Opened, phone?: string) {
  await say('kal shaam skin doctor ka appointment chahiye', phone);
  await say('1', phone);
  const visits = await store.appointments.list({ where: { status: 'booked' } });
  clock.advanceBy(1);
  return visits.at(-1)!;
}

describe('scenario 7: no-show and waitlist', () => {
  it('offers a new time after a no-show and remembers the doctor', async () => {
    const clinic = await openClinic();
    const visit = await book(clinic);
    clinic.clock.advanceTo(new Date(Date.parse(visit.startsAt) + HOUR_MS));
    const missed = await clinic.store.appointments.update(visit.id, { status: 'no_show' });
    await clinic.pipeline.outreach.visitMissed(missed);
    expect(clinic.channel.sent.at(-1)?.text).toMatch(/miss ho gayi/);
    expect((await clinic.say('BOOK'))[0]).toMatch(/Anika Rao[\s\S]*1\. /);
  });

  it('gives a cancelled time to the first person waiting, and to the next if they say no', async () => {
    const clinic = await openClinic();
    const { say, store, pipeline, clock, channel } = clinic;
    clock.advanceTo(fromIst(2026, 12, 26, 10));
    const visit = await book(clinic, '+919000000001');
    const others = ['+919000000002', '+919000000003'];
    for (const phone of others) {
      await say('hello', phone);
      const [person] = await store.patients.list({ where: { phone } });
      await store.waitlist.insert({ ...clinic.stamp, id: `w${phone.at(-1)}`, createdAt: clock.now().toISOString(), patientId: person!.id, doctorId: 'd1', from: clock.now().toISOString(), until: fromIst(2026, 12, 28).toISOString(), status: 'waiting' });
      clock.advanceBy(1);
    }
    await say('appointment cancel karna hai', '+919000000001');
    await pipeline.queue.runDue();
    expect(channel.sent.at(-1)).toMatchObject({ to: others[0], text: expect.stringContaining('opened') as string });
    expect((await say('no', others[0]))[0]).toMatch(/No problem/);
    await pipeline.queue.runDue();
    expect(channel.sent.at(-1)).toMatchObject({ to: others[1] });
    expect((await say('yes', others[1]))[0]).toMatch(/confirmed/);
    const [taken] = await store.appointments.list({ where: { status: 'booked' } });
    expect(taken?.startsAt).toBe(visit.startsAt);
    expect((await store.waitlist.list()).map((entry) => entry.status)).toEqual(['expired', 'booked']);
  });

  it('passes the time on when an offer is not answered in 30 minutes', async () => {
    const clinic = await openClinic();
    const { store, pipeline, clock, channel, say } = clinic;
    clock.advanceTo(fromIst(2026, 12, 26, 10));
    await book(clinic, '+919000000001');
    await say('hello', '+919000000002');
    const [person] = await store.patients.list({ where: { phone: '+919000000002' } });
    await store.waitlist.insert({ ...clinic.stamp, id: 'w1', patientId: person!.id, doctorId: 'd1', from: clock.now().toISOString(), until: fromIst(2026, 12, 28).toISOString(), status: 'waiting' });
    await say('appointment cancel karna hai', '+919000000001');
    await pipeline.queue.runDue();
    const offers = channel.sent.length;
    await pipeline.queue.fastForward(clock, new Date(clock.now().getTime() + 31 * MINUTE_MS));
    expect(await store.waitlist.get('w1')).toMatchObject({ status: 'expired' });
    expect(channel.sent).toHaveLength(offers);
  });

  it('puts a patient on the waitlist for the time they asked for', async () => {
    const { say, store } = await openClinic();
    await store.doctors.update('d1', { leaveDays: ['2026-12-26'] });
    expect((await say('Kal shaam skin doctor ka appointment chahiye'))[0]).toMatch(/WAITLIST/);
    expect((await say('WAITLIST'))[0]).toMatch(/waitlist/);
    expect(await store.waitlist.list()).toMatchObject([{ doctorId: 'd1', status: 'waiting', from: fromIst(2026, 12, 26, 16).toISOString() }]);
  });
});

describe('scenario 11: a child is booked by a parent', () => {
  it('sends nothing except the request to agree until the guardian confirms with a code', async () => {
    const { say, store, code, patient, channel, pipeline, clinicId } = await openClinic();
    expect((await say('meri beti ke liye skin doctor ka appointment chahiye'))[0]).toMatch(/date of birth/);
    const [request] = await say('Asha Demo, 14-05-2018');
    expect(request).toContain('Main guardian hoon');
    expect(await patient()).toMatchObject({ name: 'Asha Demo', dateOfBirth: '2018-05-14', guardian: { name: 'Demo Patient' } });

    const before = channel.sent.length;
    const [conversation] = await store.conversations.list();
    expect(await pipeline.sendStaffReply(clinicId, conversation!.id, 's1', 'Hello')).toMatchObject({ decision: 'block', violations: [{ policy: 'guardian_consent' }] });
    expect(channel.sent).toHaveLength(before);

    const [thanks, offer] = await say(code());
    expect(thanks).toMatch(/save/);
    expect(offer).toMatch(/Anika Rao[\s\S]*1\. /);
    expect(await store.consents.list({ where: { purpose: 'guardian' } })).toMatchObject([{ granted: true, channel: 'whatsapp' }]);
    expect((await say('1'))[0]).toMatch(/confirm/);
  });

  it('asks the front desk to call when the guardian uses another phone', async () => {
    const { say, store, patient } = await openClinic();
    await say('hi');
    await store.patients.update((await patient()).id, { dateOfBirth: '2012-01-01', guardian: { name: 'Demo Parent', phone: '+919000000009' } });
    expect(await say('appointment chahiye')).toEqual([]);
    expect(await store.handoffs.list()).toMatchObject([{ blockedReason: expect.stringContaining('guardian') as string }]);
  });

  it('still gives emergency guidance to a child whose guardian has not agreed', async () => {
    const { say, store, patient } = await openClinic();
    await say('hi');
    await store.patients.update((await patient()).id, { dateOfBirth: '2012-01-01' });
    expect((await say('chest pain'))[0]).toContain('112');
  });
});

describe('follow-ups and care reminders', () => {
  const plan = (clinic: Opened, patientId: string, extra: object) => ({
    ...clinic.stamp,
    id: 'c1',
    patientId,
    doctorId: 'd1',
    kind: 'care_reminder' as const,
    text: 'Take Metformin 500 mg after dinner.',
    dueAt: fromIst(2026, 12, 26, 9).toISOString(),
    status: 'scheduled' as const,
    ...extra,
  });

  it('shows a doctor text only after an identity check, then repeats it word for word', async () => {
    const clinic = await withReport();
    const { store, pipeline, clock, channel, say, code } = clinic;
    const saved = await store.carePlans.insert(plan(clinic, (await clinic.patient()).id, { repeatDays: 1 }));
    await pipeline.outreach.scheduleCarePlan(saved);
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 26, 9, 5));
    expect(channel.sent.at(-1)?.text).toMatch(/left a reminder/);
    expect(channel.sent.at(-1)?.text).not.toMatch(/Metformin/);
    await say('REMINDER');
    await say(code());
    expect((await say('15/08/1990'))[0]).toContain('Reminder from Dr. Anika Rao for you: Take Metformin 500 mg after dinner.');
    // The phone is confirmed now, so tomorrow's reminder carries the text.
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 27, 9, 5));
    expect(channel.sent.at(-1)?.text).toContain('Reminder from Dr. Anika Rao for you: Take Metformin 500 mg after dinner.');
  });

  it('announces a follow-up two days early, unless the visit is already booked', async () => {
    const clinic = await openClinic();
    const { store, pipeline, clock, channel } = clinic;
    await clinic.say('hello');
    const { id } = await clinic.patient();
    await pipeline.outreach.scheduleCarePlan(await store.carePlans.insert(plan(clinic, id, { kind: 'follow_up', text: 'Review', dueAt: fromIst(2026, 12, 30, 10).toISOString() })));
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 28, 11));
    expect(channel.sent.at(-1)).toMatchObject({ text: expect.stringContaining('30 December') as string, template: { name: 'follow_up_due' } });
    expect(await store.carePlans.get('c1')).toMatchObject({ status: 'sent' });
  });

  it('tries again later instead of losing a reminder while staff have the chat', async () => {
    const clinic = await openClinic();
    const { store, pipeline, clock, channel } = clinic;
    await clinic.say('hello');
    const [conversation] = await store.conversations.list();
    await store.conversations.update(conversation!.id, { agentsPausedAt: clock.now().toISOString() });
    await pipeline.outreach.scheduleCarePlan(await store.carePlans.insert(plan(clinic, (await clinic.patient()).id, {})));
    const before = channel.sent.length;
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 26, 10));
    expect(channel.sent).toHaveLength(before);
    await store.conversations.update(conversation!.id, { agentsPausedAt: undefined });
    await pipeline.queue.fastForward(clock, fromIst(2026, 12, 27, 10));
    expect(channel.sent).toHaveLength(before + 1);
  });
});

describe('before the visit', () => {
  it('sends the form and the clinic instructions once, word for word', async () => {
    const clinic = await openClinic();
    await clinic.store.knowledge.insert({ ...clinic.stamp, id: 'k1', kind: 'preparation', title: 'First visit', body: 'Bring your old medicine list and do not eat for 8 hours.' });
    await clinic.say('kal shaam skin doctor ka appointment chahiye');
    const [, form] = await clinic.say('1');
    expect(form).toMatch(/https:\/\/carecrew\.example\/f\/c1\./);
    expect(form).toContain('Bring your old medicine list and do not eat for 8 hours.');
    await clinic.say('appointment ka time badal do monday shaam');
    expect(await clinic.say('1')).toHaveLength(1);
  });
});

describe('scenario 9: feedback', () => {
  async function rated(text: string) {
    const clinic = await openClinic();
    const visit = await book(clinic);
    const escalated = vi.fn();
    clinic.pipeline.events.on('escalation', escalated);
    clinic.clock.advanceTo(new Date(visit.endsAt));
    await clinic.pipeline.outreach.visitCompleted(await clinic.store.appointments.update(visit.id, { status: 'completed' }));
    await clinic.pipeline.queue.fastForward(clinic.clock, fromIst(2026, 12, 27, 10));
    expect(clinic.channel.sent.at(-1)?.text).toMatch(/kaisi rahi/);
    return { ...clinic, escalated, replies: await clinic.say(text) };
  }

  it('sends a poor rating to the manager with the comment, and never asks for a review', async () => {
    const { replies, escalated, say, store } = await rated('1');
    expect(replies[0]).toMatch(/manager/);
    expect(replies.join()).not.toMatch(/review|https/);
    expect(escalated).toHaveBeenCalledOnce();
    expect((await say('Two hour wait and rude reception'))[0]).toMatch(/manager/i);
    expect(await store.feedback.list()).toMatchObject([{ rating: 1, comment: 'Two hour wait and rude reception', escalatedAt: expect.any(String) as string, reviewRequestedAt: undefined }]);
  });

  it('asks a happy patient for a review', async () => {
    const { replies, escalated, store } = await rated('5 stars');
    expect(replies[0]).toContain('https://example.com/review');
    expect(escalated).not.toHaveBeenCalled();
    expect(await store.feedback.list()).toMatchObject([{ rating: 5, escalatedAt: undefined }]);
  });

  it('sends a medical comment to the doctor and keeps it from the manager', async () => {
    const { say, store } = await rated('2');
    expect((await say('my rash got worse after the cream'))[0]).toMatch(/doctor/);
    expect(await store.handoffs.list({ where: { queue: 'clinical' } })).toHaveLength(1);
    expect((await store.feedback.list())[0]?.comment).toMatch(/clinical inbox/);
  });

  it('treats a new request after a rating as a request', async () => {
    const { say } = await rated('2');
    expect((await say('kal shaam skin doctor ka appointment chahiye'))[0]).toMatch(/1\. /);
  });
});

describe('billing', () => {
  async function withDue() {
    const clinic = await openClinic();
    await clinic.say('hello');
    const invoice = await clinic.store.invoices.insert({ ...clinic.stamp, id: 'i1', patientId: (await clinic.patient()).id, description: 'Skin biopsy', amountPaise: 80_000, status: 'due', dueAt: clinic.clock.now().toISOString(), claimStatus: 'submitted' });
    return { ...clinic, invoice };
  }

  it('shares the amount and a link, but not what the bill is for', async () => {
    const { say, services } = await withDue();
    const [reply] = await say('payment link bhejo');
    expect(reply).toContain('₹800');
    expect(reply).not.toMatch(/biopsy/i);
    expect(await findLink(services, linkIn(reply).split('/pay/')[1] ?? '', 'payment')).toMatchObject({ link: { targetId: 'i1' } });
  });

  it('reminds at most three times, in the daytime, and stops once paid', async () => {
    const { pipeline, invoice, clock, channel, store } = await withDue();
    await pipeline.outreach.schedulePaymentReminder(invoice);
    const before = channel.sent.length;
    await pipeline.queue.fastForward(clock, new Date(clock.now().getTime() + 60 * DAY_MS));
    expect(channel.sent.slice(before).map((message) => message.template?.name)).toEqual(['payment_due', 'payment_due', 'payment_due']);
    expect(await store.invoices.get('i1')).toMatchObject({ remindersSent: 3 });
  });

  it('gives the claim status staff entered and knows when nothing is due', async () => {
    const { say, store } = await withDue();
    expect((await say('What is my claim status?'))[0]).toMatch(/sent to the insurer/);
    await store.invoices.update('i1', { status: 'paid' });
    expect((await say('What is my due payment?'))[0]).toMatch(/nothing to pay/);
  });
});

describe('clinic information', () => {
  it('answers from the knowledge base, word for word', async () => {
    const { say, store, stamp } = await openClinic();
    await store.knowledge.insert({ ...stamp, id: 'k1', kind: 'service', title: 'ECG', body: 'ECG is done from 9 am to 8 pm.', pricePaise: 40_000 });
    await store.knowledge.insert({ ...stamp, id: 'k2', kind: 'insurance', title: 'Star Health', body: 'We give the papers you need to claim.' });
    expect((await say('ECG ka rate kitna hai'))[0]).toBe('ECG (₹400): ECG is done from 9 am to 8 pm.');
    expect((await say('do you accept insurance'))[0]).toContain('Star Health');
  });
});
