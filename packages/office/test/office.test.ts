import { beforeEach, describe, expect, it } from 'vitest';
import { Pipeline } from '@carecrew/agents';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { fixedClock, fromIst, HOUR_MS, type Role } from '@carecrew/core';
import { DEMO_CLINIC_ID, demoPhone, seedDemo } from '@carecrew/demo';
import { AccessDenied } from '@carecrew/security';
import { InMemoryStore } from '@carecrew/store';
import { Office } from '../src/index';

async function openOffice() {
  const store = new InMemoryStore();
  const clock = fixedClock(fromIst(2026, 12, 25, 15));
  await seedDemo(store, clock);
  const channel = new SimulatedWhatsAppChannel();
  const errors: unknown[] = [];
  const pipeline = new Pipeline({ store, clock, channel, onError: (error) => errors.push(error) });
  const clinic = store.forClinic(DEMO_CLINIC_ID);
  const as = (role: Role, doctorId?: string) =>
    new Office({ store, clock, pipeline, staff: { staffId: `${DEMO_CLINIC_ID}-${role}`, clinicId: DEMO_CLINIC_ID, role, doctorId } });
  let count = 0;
  const say = async (patient: number, text: string) => {
    clock.advanceBy(1000);
    await pipeline.receive({ clinicId: DEMO_CLINIC_ID, from: demoPhone(patient), text, externalId: `t.${++count}` });
  };
  return { clinic, clock, channel, as, say };
}

let office: Awaited<ReturnType<typeof openOffice>>;
beforeEach(async () => {
  office = await openOffice();
});

describe('scenario 10: who can see what', () => {
  it('hides medical messages from reception and billing but shows them to a nurse', async () => {
    const { as } = office;
    const [question] = await as('nurse').clinicalInbox();
    expect(question?.text).toBeTruthy();
    for (const role of ['receptionist', 'billing'] as const) {
      const thread = await as(role).thread(question!.conversationId);
      const hidden = thread.messages.filter((message) => message.text === undefined);
      expect(hidden).toHaveLength(1);
      expect(JSON.stringify([thread, await as(role).conversations()])).not.toContain(question!.text);
      await expect(as(role).clinicalInbox()).rejects.toThrow(AccessDenied);
      await expect(as(role).answerClinical(question!.id, 'Hello')).rejects.toThrow(AccessDenied);
    }
  });

  it('also hides the doctor reply from reception', async () => {
    const { as } = office;
    const [question] = await as('nurse').clinicalInbox();
    await as('nurse').answerClinical(question!.id, 'Private medical answer');
    expect(JSON.stringify(await as('receptionist').thread(question!.conversationId))).not.toContain('Private medical answer');
    expect(JSON.stringify(await as('nurse').thread(question!.conversationId))).toContain('Private medical answer');
  });

  it('shows doctors their own patients, plus questions from patients who have no doctor yet', async () => {
    const { as, clinic } = office;
    const rao = as('doctor', 'demo-dr-rao');
    const own = new Set((await clinic.appointments.list({ where: { doctorId: 'demo-dr-rao' } })).map((visit) => visit.patientId));
    const seen = await rao.conversations();
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((item) => own.has(item.patient.id))).toBe(true);
    const others = (await as('receptionist').conversations()).find((item) => !own.has(item.patient.id));
    await expect(rao.thread(others!.id)).rejects.toThrow(/not yours/);
    expect((await rao.clinicalInbox()).length).toBeGreaterThan(0);
  });

  it('gives managers numbers but no conversations, and masks patients in approvals', async () => {
    const manager = office.as('manager');
    await expect(manager.conversations()).rejects.toThrow(AccessDenied);
    const metrics = await manager.metrics();
    expect(metrics.automaticReplies).toBeGreaterThan(0);
    expect(metrics.medianFirstReply).toBeLessThan(60);
    expect(JSON.stringify(metrics)).not.toMatch(/\+91/);
    const [draft] = await manager.approvals();
    expect(draft?.patient.phone).toContain('•');
    await expect(office.as('receptionist').metrics()).rejects.toThrow(AccessDenied);
  });

  it('records every view, reply and refused attempt', async () => {
    const { as, clinic } = office;
    const reception = as('receptionist');
    const [first] = await reception.conversations();
    await reception.thread(first!.id);
    await expect(reception.clinicalInbox()).rejects.toThrow();
    const log = await clinic.auditLog.list();
    expect(log.map((entry) => entry.action)).toEqual(expect.arrayContaining(['view', 'denied']));
    expect(log.some((entry) => entry.entityId === first!.id && entry.patientId === first!.patient.id)).toBe(true);
  });
});

describe('daily work', () => {
  it('sends a clinical answer word for word and clears it from the inbox', async () => {
    const { as, channel, clinic } = office;
    const nurse = as('nurse');
    const before = await nurse.clinicalInbox();
    // The question may be older than the 24-hour window, so a fresh one is used.
    const recent = before.at(-1)!;
    const answer = 'Please visit us today at 6 pm. Bring your earlier reports.';
    expect((await nurse.answerClinical(recent.id, `  ${answer} `)).decision).toBe('send');
    expect(channel.sent.at(-1)?.text).toBe(answer);
    expect(await nurse.clinicalInbox()).toHaveLength(before.length - 1);
    expect((await clinic.conversations.get(recent.conversationId))?.status).toBe('open');
    await expect(nurse.answerClinical(recent.id, answer)).rejects.toThrow(/already/);
  });

  it('keeps the question open when the answer cannot be sent', async () => {
    const { as, clock, channel } = office;
    const [question] = await as('nurse').clinicalInbox();
    clock.advanceBy(48 * HOUR_MS);
    const sent = channel.sent.length;
    expect((await as('nurse').answerClinical(question!.id, 'Hello')).decision).toBe('block');
    expect(channel.sent).toHaveLength(sent);
    expect((await as('nurse').clinicalInbox()).map((item) => item.id)).toContain(question!.id);
  });

  it('lets only a manager approve a discount', async () => {
    const { as, channel } = office;
    const [draft] = await as('receptionist').approvals();
    expect(draft?.canDecide).toBe(false);
    await expect(as('receptionist').approve(draft!.id)).rejects.toThrow(AccessDenied);
    const verdict = await as('manager').approve(draft!.id, 'We can offer 5% off this visit.');
    expect(verdict.decision).toBe('send');
    expect(channel.sent.at(-1)?.text).toBe('We can offer 5% off this visit.');
    const [next] = await as('manager').approvals();
    await as('manager').reject(next!.id, 'Not this time');
    await expect(as('manager').approve(next!.id)).rejects.toThrow(/already/);
  });

  it('answers a front-desk item from the conversation and pauses agents on request', async () => {
    const { as, say, channel } = office;
    const reception = as('receptionist');
    const [item] = await reception.frontDeskQueue();
    expect(item?.patient.phone).toBe(demoPhone(10));
    await reception.setPaused(item!.conversationId, true);
    expect((await reception.reply(item!.conversationId, 'Yes, we will help you.')).decision).toBe('send');
    expect(await reception.frontDeskQueue()).toEqual([]);
    const before = channel.sent.length;
    await say(10, 'clinic ka address bhejo');
    expect(channel.sent).toHaveLength(before);
    await reception.setPaused(item!.conversationId, false);
    await say(10, 'clinic ka address bhejo');
    expect(channel.sent).toHaveLength(before + 1);
  });

  it('shows an open emergency in full to every role and resumes agents only when all are closed', async () => {
    const { as, say, clinic, channel } = office;
    await say(3, 'chest pain');
    await say(3, 'saans nahi aa rahi');
    const billing = as('billing');
    const open = (await billing.emergencies()).filter((alert) => alert.status === 'active');
    expect(open).toHaveLength(2);
    expect(open[0]).toMatchObject({ patient: { phone: demoPhone(3) }, text: 'saans nahi aa rahi' });
    const { conversationId } = open[0]!;
    await expect(as('receptionist').setPaused(conversationId, false)).rejects.toThrow(/emergency/);

    await billing.acknowledgeEmergency(open[0]!.id);
    await expect(billing.closeEmergency(open[0]!.id, '  ')).rejects.toThrow();
    await billing.closeEmergency(open[0]!.id, 'Called the family');
    expect((await clinic.conversations.get(conversationId))?.agentsPausedAt).toBeDefined();
    await billing.closeEmergency(open[1]!.id, 'Reached hospital');
    expect(await clinic.conversations.get(conversationId)).toMatchObject({ status: 'open', agentsPausedAt: undefined });
    const closed = (await billing.emergencies()).find((alert) => alert.id === open[0]!.id);
    expect(closed?.text).toBeUndefined();
    const before = channel.sent.length;
    await say(3, 'clinic ka address bhejo');
    expect(channel.sent).toHaveLength(before + 1);
  });
});
