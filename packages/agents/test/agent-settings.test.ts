import { fromIst, type Entities } from '@carecrew/core';
import { describe, expect, it } from 'vitest';
import { wording } from '../src/index';
import { openClinic } from './clinic';

type Setting = Partial<Entities['agentSettings']> & Pick<Entities['agentSettings'], 'agent'>;

async function withSetting(setting: Setting) {
  const clinic = await openClinic();
  await clinic.store.agentSettings.insert({ ...clinic.stamp, id: 'a1', enabled: true, autonomy: 'full_auto', tone: 'warm', ...setting });
  return clinic;
}

describe('agent settings', () => {
  it('gives a message to a person when the agent is off, outside its hours or does not use the language', async () => {
    // It is 6 pm in the test clinic.
    for (const limits of [{ enabled: false }, { hours: { start: '09:00', end: '17:00' } }, { languages: ['en' as const] }]) {
      const { say, store } = await withSetting({ agent: 'front_desk', ...limits });
      expect(await say('fees kitni hai')).toEqual([wording.sharedWithStaff.hinglish()]);
      expect(await store.handoffs.list({})).toMatchObject([{ queue: 'front_desk' }]);
    }
  });

  it('answers inside its hours and languages', async () => {
    const { say, clock } = await withSetting({ agent: 'front_desk', hours: { start: '18:00', end: '19:00' }, languages: ['hinglish'] });
    expect((await say('fees kitni hai')).join()).toContain('₹');
    clock.advanceTo(fromIst(2026, 12, 25, 19));
    expect(await say('fees kitni hai')).toEqual([wording.sharedWithStaff.hinglish()]);
  });

  it('never holds back emergency guidance', async () => {
    const { say, store, stamp } = await openClinic();
    for (const agent of ['front_desk', 'scheduler', 'follow_up'] as const) {
      await store.agentSettings.insert({ ...stamp, id: agent, agent, enabled: false, autonomy: 'draft_only', tone: 'formal', languages: ['en'] });
    }
    expect((await say('seene mein dard ho raha hai')).join()).toContain('112');
  });

  it('asks before sending money matters, unless the agent is on full auto', async () => {
    const ask = async (autonomy: Entities['agentSettings']['autonomy']) => {
      const { say, store, patient, stamp } = await withSetting({ agent: 'billing', autonomy });
      await say('hello');
      await store.invoices.insert({ ...stamp, id: 'i1', patientId: (await patient()).id, description: 'Visit', amountPaise: 50_000, status: 'due', claimStatus: 'none', dueAt: '2026-12-20T00:00:00.000Z' });
      return { replies: await say('payment link bhejo'), approvals: await store.approvals.list({}) };
    };
    expect(await ask('full_auto')).toMatchObject({ replies: [expect.stringContaining('https://')], approvals: [] });
    // The patient hears that a person will answer. On "Draft only" nothing goes out at all.
    expect(await ask('auto_safe')).toMatchObject({ replies: [wording.sharedWithStaff.hinglish()], approvals: [{ status: 'pending', reason: expect.stringContaining('private links') as string }] });
    expect(await ask('draft_only')).toMatchObject({ replies: [], approvals: [{ status: 'pending' }] });
  });

  it('sends planned messages outside working hours, in a language the agent uses', async () => {
    const { say, store, patient, pipeline, channel, clinicId, stamp } = await withSetting({ agent: 'reports', hours: { start: '08:00', end: '09:00' }, languages: ['en'] });
    await say('namaste ji, report kab milegi');
    await store.reports.insert({ ...stamp, id: 'r1', patientId: (await patient()).id, title: 'Blood test', status: 'ready', fileKey: 'f1' });
    await pipeline.outreach.reportReady(clinicId, 'r1');
    expect(channel.sent.at(-1)?.text).toBe(wording.reportReady.en('Demo Clinic'));
  });

  it('uses the wording the clinic had approved', async () => {
    const { say, store, patient, pipeline, channel, clinicId, stamp } = await openClinic();
    await say('hello');
    await store.templates.update('report_ready-en', { body: 'Hello from {{1}}: your report has arrived. Reply REPORT to open it.', proposed: { body: 'Not approved {{1}} yet.', status: 'pending', submittedAt: stamp.createdAt } });
    await store.reports.insert({ ...stamp, id: 'r1', patientId: (await patient()).id, title: 'Blood test', status: 'ready', fileKey: 'f1' });
    await pipeline.outreach.reportReady(clinicId, 'r1');
    expect(channel.sent.at(-1)?.text).toBe('Hello from Demo Clinic: your report has arrived. Reply REPORT to open it.');
  });
});
