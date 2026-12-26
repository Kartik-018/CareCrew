import { beforeEach, describe, expect, it } from 'vitest';
import { fromIst, HOUR_MS, type Role } from '@carecrew/core';
import { demoPhone, sampleReport } from '@carecrew/demo';
import { AccessDenied } from '@carecrew/security';
import { BillDesk, CareDesk, FeedbackDesk, PatientDesk, PublicLinks, ReportDesk, StaffAssistant, VisitDesk, type PaymentRequest } from '../src/index';
import { openOffice } from './open-office';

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
    const times = (await reception.conversations()).map((row) => row.at);
    expect(times).toEqual([...times].sort().reverse());
    const [first] = await reception.conversations();
    await reception.thread(first!.id);
    await expect(reception.clinicalInbox()).rejects.toThrow();
    const log = await clinic.auditLog.list();
    expect(log.map((entry) => entry.action)).toEqual(expect.arrayContaining(['view', 'denied']));
    expect(log.some((entry) => entry.entityId === first!.id && entry.patientId === first!.patient.id)).toBe(true);
  });
});

describe('the staff assistant and live activity', () => {
  it('gives each role its own task list and leaves out empty tasks', async () => {
    const { desk } = office;
    const names = async (role: Role, doctorId?: string) => (await desk(StaffAssistant, role, doctorId).brief()).tasks.map((task) => task.name);
    expect(await names('receptionist')).toEqual(expect.arrayContaining(['front_desk', 'approvals', 'to_mark']));
    expect(await names('receptionist')).not.toContain('clinical');
    expect(await names('nurse')).toEqual(expect.arrayContaining(['clinical', 'reports_to_add']));
    expect(await names('manager')).toEqual(['approvals', 'unhappy']);
    expect(await names('billing')).toEqual(['overdue_bills']);
    expect(await names('admin')).toEqual([]);
  });

  it('counts the visits of a doctor and hides names and money from the wrong roles', async () => {
    const { desk, clinic, clock } = office;
    const brief = await desk(StaffAssistant, 'doctor', 'demo-dr-iyer').brief();
    expect(brief).toMatchObject({ part: 'afternoon', money: undefined });
    const { visits } = brief;
    expect(visits!.done + visits!.missed.length + visits!.toMark + visits!.left).toBeGreaterThanOrEqual(visits!.total - 1);
    expect((await desk(StaffAssistant, 'billing').brief()).visits).toBeUndefined();
    const visit = (await clinic.appointments.list({ where: { status: 'booked' }, orderBy: 'startsAt' }))[0]!;
    clock.advanceTo(new Date(Math.max(Date.parse(visit.endsAt), clock.now().getTime())));
    await desk(VisitDesk, 'receptionist').missed(visit.id);
    const evening = await desk(StaffAssistant, 'manager').brief();
    expect(evening.visits!.missed[0]?.name).toContain('•');
    expect(evening.money!.dueCount).toBeGreaterThan(0);
  });

  it('shows what the crew did, without patients for a manager and only own patients for a doctor', async () => {
    const { as, clinic, say } = office;
    await say(5, 'clinic ka address bhejo');
    const reception = await as('receptionist').activity();
    expect(reception.length).toBeGreaterThan(3);
    expect(reception[0]?.patient?.phone).toBe(demoPhone(5));
    expect(JSON.stringify(await as('manager').activity())).not.toMatch(/\+91|"patient"/);
    const own = new Set((await clinic.appointments.list({ where: { doctorId: 'demo-dr-rao' } })).map((visit) => visit.patientId));
    for (const step of await as('doctor', 'demo-dr-rao').activity()) expect(own.has(step.patient!.id)).toBe(true);
  });

  it('records a screen that refreshes itself as one view, and does not record plain counts', async () => {
    const { as, clinic, clock } = office;
    const views = async () => (await clinic.auditLog.list({ where: { action: 'view' } })).length;
    for (let refresh = 0; refresh < 5; refresh++) await as('receptionist').waiting();
    expect(await views()).toBe(0);
    for (let refresh = 0; refresh < 5; refresh++) await as('receptionist').conversations();
    expect(await views()).toBe(1);
    await as('nurse').conversations();
    clock.advanceBy(HOUR_MS);
    await as('receptionist').conversations();
    expect(await views()).toBe(3);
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

  it('says why a conversation waits for the front desk and lets reception finish it without a message', async () => {
    const { as, clinic, clock, channel } = office;
    const reception = as('receptionist');
    const [item] = await reception.frontDeskQueue();
    const { conversationId } = item!;
    const reason = 'WhatsApp could not deliver a message to this patient. Please call them if it is important';
    clock.advanceBy(HOUR_MS);
    const later = clock.now().toISOString();
    const add = (id: string) => clinic.handoffs.insert({ id, clinicId: 'demo-clinic', createdAt: later, updatedAt: later, conversationId, patientId: item!.patient.id, queue: 'front_desk', blockedReason: reason, topics: [], unexplainedWords: [], status: 'open' });
    const newer = await add('undelivered-1');
    await add('undelivered-2');
    const inList = async (role: Role) => (await as(role).conversations()).find((row) => row.id === conversationId)?.task;
    expect(await inList('receptionist')).toMatchObject({ reason });
    expect((await reception.thread(conversationId)).tasks).toHaveLength(2);
    for (const role of ['nurse', 'billing', 'manager'] as const) await expect(as(role).finishTask(newer.id)).rejects.toThrow();

    const before = channel.sent.length;
    await reception.finishTask(newer.id);
    expect((await inList('receptionist'))?.id).toBe(item!.id);
    await reception.finishTask(item!.id);
    expect(await inList('receptionist')).toBeUndefined();
    expect(await clinic.conversations.get(conversationId)).toMatchObject({ status: 'open' });
    expect(channel.sent).toHaveLength(before);
    await expect(reception.finishTask(item!.id)).rejects.toThrow(/already/);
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

const tokenIn = (text: string | undefined) => /\/(?:r|f|pay)\/(\S+)/.exec(text ?? '')?.[1] ?? '';

describe('visits', () => {
  it('moves a visit, tells the patient, and refuses a time that is taken', async () => {
    const { desk, clinic, channel } = office;
    const visits = desk(VisitDesk, 'receptionist');
    const booked = await clinic.appointments.list({ where: { status: 'booked', doctorId: 'demo-dr-rao' }, orderBy: 'startsAt' });
    const [visit] = booked;
    const days = await visits.day(new Date(visit!.startsAt));
    const free = days.find((day) => day.id === 'demo-dr-rao')!.free.at(-1)!;
    expect(await visits.move(visit!.id, 'demo-dr-rao', free)).toBeDefined();
    expect(await clinic.appointments.get(visit!.id)).toMatchObject({ startsAt: free, status: 'booked' });
    expect(channel.sent.at(-1)?.template?.name ?? channel.sent.at(-1)?.text).toMatch(/visit_moved|appointment/);
    const [patient] = await clinic.patients.list({ limit: 1 });
    await expect(visits.book(patient!.id, 'demo-dr-rao', free)).rejects.toThrow(/taken/);
  });

  it('tells the patient when staff cancel a visit, but not about one whose time has passed', async () => {
    const { desk, clinic, channel, clock } = office;
    const visits = desk(VisitDesk, 'receptionist');
    const [first, second] = await clinic.appointments.list({ where: { status: 'booked', doctorId: 'demo-dr-rao' }, orderBy: 'startsAt' });
    const { phone } = (await clinic.patients.get(first!.patientId))!;
    expect(await visits.cancel(first!.id)).toMatchObject({ told: { decision: 'send' }, wasPast: false });
    expect(channel.sent.at(-1)).toMatchObject({ to: phone, template: { name: 'visit_cancelled' } });
    expect((await clinic.jobs.list({ where: { status: 'waiting', type: 'appointment_reminder' } })).some((job) => job.payload['appointmentId'] === first!.id)).toBe(false);
    clock.advanceTo(new Date(second!.endsAt));
    const sent = channel.sent.length;
    expect(await visits.cancel(second!.id)).toEqual({ wasPast: true });
    expect(channel.sent).toHaveLength(sent);
  });

  it('does not let staff finish a visit before it starts, or a doctor finish another doctor\'s visit', async () => {
    const { desk, clinic, clock } = office;
    const [visit] = await clinic.appointments.list({ where: { status: 'booked', doctorId: 'demo-dr-rao' }, orderBy: 'startsAt' });
    await expect(desk(VisitDesk, 'receptionist').complete(visit!.id)).rejects.toThrow(/not started/);
    clock.advanceTo(new Date(visit!.endsAt));
    await expect(desk(VisitDesk, 'doctor', 'demo-dr-iyer').complete(visit!.id)).rejects.toThrow(/another doctor/);
    await desk(VisitDesk, 'doctor', 'demo-dr-rao').complete(visit!.id);
    expect(await clinic.appointments.get(visit!.id)).toMatchObject({ status: 'completed' });
  });

  it('shows a doctor only their own column and a manager only masked names', async () => {
    const { desk, clock } = office;
    expect((await desk(VisitDesk, 'doctor', 'demo-dr-rao').day(clock.now())).map((day) => day.id)).toEqual(['demo-dr-rao']);
    const names = (await desk(VisitDesk, 'manager').day(clock.now())).flatMap((day) => day.visits.map((visit) => visit.patient.name));
    for (const name of names) expect(name).toContain('•');
  });
});

describe('reports and private links', () => {
  async function shared() {
    const { clinic, desk, say, services } = office;
    const patient = (await clinic.patients.list({ where: { phone: demoPhone(2) } }))[0]!;
    await clinic.patients.update(patient.id, { dateOfBirth: '1990-08-15' });
    await desk(ReportDesk, 'nurse').add(patient.id, 'Lipid profile', sampleReport('Demo'));
    await say(2, 'REPORT');
    await say(2, services.sms.lastCode()!.code);
    await say(2, '15-08-1990');
    return { patient, token: tokenIn(office.channel.sent.at(-1)?.text) };
  }

  it('hides the test name and the file from reception', async () => {
    const { desk } = office;
    await shared();
    const reception = desk(ReportDesk, 'receptionist');
    const list = await reception.list();
    expect(list.length).toBeGreaterThan(0);
    expect(JSON.stringify(list)).not.toContain('Lipid');
    await expect(reception.open(list[0]!.id)).rejects.toThrow(AccessDenied);
    await expect(desk(ReportDesk, 'billing').list()).rejects.toThrow(AccessDenied);
  });

  it('opens the file with the link, records it, and stops when the link expires', async () => {
    const { links, clinic, clock } = office;
    const { token, patient } = await shared();
    expect(await links.report(token)).toMatchObject({ clinic: 'Neem Tree Clinic' });
    for (const [spoken, page] of [['hi', 'hi'], ['hinglish', 'en'], ['en', 'en']] as const) {
      await clinic.patients.update(patient.id, { language: spoken });
      expect(await links.language(token, 'report')).toBe(page);
    }
    // The wrong kind of link, or one that has ended, says nothing about the patient.
    expect(await links.language(token, 'payment')).toBeUndefined();
    const [report] = await clinic.reports.list({ where: { patientId: patient.id } });
    expect(report?.status).toBe('shared');
    expect((await links.reportFile(token))?.type).toBe('application/pdf');
    expect(await clinic.reports.get(report!.id)).toMatchObject({ status: 'viewed' });
    expect(await clinic.auditLog.list({ where: { patientId: patient.id, entity: 'reports', action: 'view' } })).not.toEqual([]);
    clock.advanceBy(24 * HOUR_MS);
    expect(await links.reportFile(token)).toBeUndefined();
    expect(await links.language(token, 'report')).toBeUndefined();
    expect(await links.report('demo-clinic.nonsense')).toBeUndefined();
  });

  it('refuses a file that only pretends to be a PDF', async () => {
    const { desk, clinic } = office;
    const [patient] = await clinic.patients.list({ limit: 1 });
    await expect(desk(ReportDesk, 'nurse').add(patient!.id, 'x', new TextEncoder().encode('<script>'))).rejects.toThrow(/PDF, JPG or PNG/);
  });
});

describe('dates in India', () => {
  it('accepts a baby born today, even before 5:30 am when it is still yesterday in UTC', async () => {
    const reception = office.desk(PatientDesk, 'receptionist');
    office.clock.advanceTo(fromIst(2026, 12, 26, 2));
    const baby = { name: 'Baby Demo', language: 'en' as const, guardian: { name: 'Parent Demo', phone: '+911000009999' } };
    await reception.add({ ...baby, phone: '+911000009999', dateOfBirth: '2026-12-26' });
    await expect(reception.add({ ...baby, phone: '+911000009998', dateOfBirth: '2026-12-27' })).rejects.toThrow(/future/);
  });
});

describe('registration form', () => {
  async function form() {
    const { say, channel } = office;
    await say(500, 'kal shaam skin doctor ka appointment chahiye');
    await say(500, '1');
    return tokenIn(channel.sent.at(-1)?.text);
  }
  const answers = { name: 'Demo Person', birthDate: '1985-02-03', marketing: false, guardianAgrees: false, language: 'hi' as const };

  it('saves details, separate marketing consent and earlier reports, and works once', async () => {
    const { links, clinic } = office;
    const token = await form();
    expect(await links.registration(token)).toMatchObject({ done: false, insurers: ['Star Health'] });
    expect(await links.submitRegistration(token, { ...answers, insurer: 'Star Health' }, [{ name: 'old.pdf', content: sampleReport('x') }])).toBe('saved');
    const [patient] = await clinic.patients.list({ where: { phone: demoPhone(500) } });
    expect(patient).toMatchObject({ name: 'Demo Person', dateOfBirth: '1985-02-03', insurer: 'Star Health' });
    expect(await clinic.documents.list({ where: { patientId: patient!.id } })).toMatchObject([{ title: 'old.pdf', kind: 'previous_report', addedBy: 'patient' }]);
    expect(await clinic.consents.list({ where: { patientId: patient!.id, purpose: 'marketing' } })).toMatchObject([{ granted: false, channel: 'form', text: expect.stringContaining('ऑफ़र') as string }]);
    expect(await links.submitRegistration(token, answers, [])).toBe('expired');
  });

  it('needs a guardian for a child', async () => {
    const { links, clinic } = office;
    const token = await form();
    const child = { ...answers, birthDate: '2019-02-03' };
    expect(await links.submitRegistration(token, child, [])).toBe('guardian_needed');
    expect(await links.submitRegistration(token, { ...child, guardianName: 'Demo Parent', guardianAgrees: true }, [])).toBe('saved');
    const [patient] = await clinic.patients.list({ where: { phone: demoPhone(500) } });
    expect(await clinic.consents.list({ where: { patientId: patient!.id, purpose: 'guardian' } })).toMatchObject([{ granted: true }]);
  });
});

describe('bills, care plans and feedback', () => {
  it('shows billing staff prices and dues, but not who needs a follow-up', async () => {
    const { desk } = office;
    const bills = desk(BillDesk, 'billing');
    expect((await bills.prices()).length).toBeGreaterThan(3);
    expect(await bills.discountsWaiting()).toBe(2);
    await expect(desk(CareDesk, 'billing').list()).rejects.toThrow(AccessDenied);
  });

  it('takes a payment once, thanks the patient and stops the reminders', async () => {
    const { desk, clinic, links, say, channel, clock, pipeline } = office;
    const [patient] = await clinic.patients.list({ where: { phone: demoPhone(2) } });
    await desk(BillDesk, 'billing').add(patient!.id, 'Consultation', 70_000, clock.now().toISOString());
    await say(2, 'payment link bhejo');
    const token = tokenIn(channel.sent.at(-1)?.text);
    expect(await links.payment(token)).toMatchObject({ amountPaise: 70_000, status: 'due' });
    const before = channel.sent.length;
    expect(await links.pay(token)).toEqual({ isPaid: true });
    expect(await links.pay(token)).toEqual({ isPaid: true });
    expect(channel.sent.slice(before).map((message) => message.text)).toEqual([expect.stringMatching(/₹700/)]);
    await pipeline.queue.fastForward(clock, new Date(clock.now().getTime() + 72 * HOUR_MS));
    expect(channel.sent.slice(before).filter((message) => message.to === patient!.phone && message.template?.name === 'payment_due')).toEqual([]);
    await expect(desk(BillDesk, 'receptionist').list()).rejects.toThrow(AccessDenied);
  });

  it('sends the patient to a real payment service and waits for its confirmation', async () => {
    const { desk, clinic, say, channel, clock, services, pipeline } = office;
    const requests: PaymentRequest[] = [];
    const provider = { name: 'test', start: (payment: PaymentRequest) => Promise.resolve({ url: `https://pay.example/${requests.push(payment)}` }) };
    const links = new PublicLinks(services, pipeline, provider);
    const [patient] = await clinic.patients.list({ where: { phone: demoPhone(2) } });
    await desk(BillDesk, 'billing').add(patient!.id, 'Consultation', 70_000, clock.now().toISOString());
    await say(2, 'payment link bhejo');
    const token = tokenIn(channel.sent.at(-1)?.text);
    expect(await links.pay(token)).toEqual({ url: 'https://pay.example/1' });
    expect(requests[0]).toMatchObject({ amountPaise: 70_000 });
    // What the bill is for says something about health, so the payment service is not told.
    expect(JSON.stringify(requests)).not.toMatch(/Consultation/);
    expect(await links.payment(token)).toMatchObject({ status: 'due', canPay: true });
    const { reference } = requests[0]!;
    expect(await links.confirmPayment(reference, 100)).toBe(false);
    expect(await links.confirmPayment(`other-clinic.${reference.split('.')[1]}`, 70_000)).toBe(false);
    expect(await links.payment(token)).toMatchObject({ status: 'due' });
    expect(await links.confirmPayment(reference, 70_000)).toBe(true);
    expect(await links.payment(token)).toMatchObject({ status: 'paid' });
  });

  it('takes no payment while no payment service is connected', async () => {
    const { desk, clinic, say, channel, clock, services, pipeline } = office;
    const links = new PublicLinks(services, pipeline);
    const [patient] = await clinic.patients.list({ where: { phone: demoPhone(2) } });
    await desk(BillDesk, 'billing').add(patient!.id, 'Consultation', 70_000, clock.now().toISOString());
    await say(2, 'payment link bhejo');
    const token = tokenIn(channel.sent.at(-1)?.text);
    expect(await links.payment(token)).toMatchObject({ canPay: false });
    expect(await links.pay(token)).toEqual({ isPaid: false });
    expect(await links.payment(token)).toMatchObject({ status: 'due' });
  });

  it('lets only a doctor write a care plan, for their own patients', async () => {
    const { desk, clinic, clock } = office;
    const ofDoctor = await clinic.appointments.list({ where: { doctorId: 'demo-dr-rao' } });
    const [visit] = ofDoctor;
    const plan = { patientId: visit!.patientId, kind: 'care_reminder' as const, text: 'Apply the cream at night.', dueAt: new Date(clock.now().getTime() + HOUR_MS).toISOString() };
    await expect(desk(CareDesk, 'nurse').add(plan)).rejects.toThrow(AccessDenied);
    await desk(CareDesk, 'doctor', 'demo-dr-rao').add(plan);
    expect(JSON.stringify(await desk(CareDesk, 'receptionist').list())).not.toContain('Apply the cream');
    expect(JSON.stringify(await desk(CareDesk, 'nurse').list())).toContain('Apply the cream');
    const others = await clinic.appointments.list({ where: { doctorId: 'demo-dr-iyer' } });
    const stranger = others.find((item) => ofDoctor.every(({ patientId }) => patientId !== item.patientId))!;
    await expect(desk(CareDesk, 'doctor', 'demo-dr-rao').add({ ...plan, patientId: stranger.patientId })).rejects.toThrow(/not yours/);
  });

  it('gives the manager the number of an unhappy patient until the case is closed', async () => {
    const { desk } = office;
    const manager = desk(FeedbackDesk, 'manager');
    const open = (await manager.list()).find((entry) => entry.state === 'open')!;
    expect(open.patient.phone).toMatch(/^\+911/);
    await manager.resolve(open.id, 'Called and said sorry.');
    const closed = (await manager.list()).find((entry) => entry.id === open.id)!;
    expect(closed).toMatchObject({ state: 'resolved' });
    expect(closed.patient.phone).toContain('•');
  });
});

describe('patient records', () => {
  const details = { name: 'Demo Walk-in', phone: '+911000009999', dateOfBirth: '1980-01-01', language: 'hi' as const };

  it('adds a patient with recorded consent and refuses a number that is already used', async () => {
    const { desk, clinic } = office;
    const reception = desk(PatientDesk, 'receptionist');
    const id = await reception.add(details);
    expect(await clinic.consents.list({ where: { patientId: id } })).toMatchObject([{ purpose: 'care', granted: true, channel: 'front_desk', text: expect.stringContaining('मैसेज') as string }]);
    await expect(reception.add(details)).rejects.toThrow(/already has this number/);
    expect(await reception.search('walk-in')).toMatchObject([{ id, age: 46 }]);
    expect(await reception.search('009999')).toHaveLength(1);
  });

  it('forgets a confirmed phone when the number changes', async () => {
    const { desk, clinic } = office;
    const reception = desk(PatientDesk, 'receptionist');
    const id = await reception.add(details);
    await clinic.patients.update(id, { phoneVerifiedAt: '2026-12-25T00:00:00.000Z' });
    await reception.update(id, { ...details, phone: '+911000009998' });
    expect((await clinic.patients.get(id))?.phoneVerifiedAt).toBeUndefined();
  });

  it('shows reception no medical files, test names or doctor notes, and a doctor no other doctor\'s patient', async () => {
    const { desk, clinic } = office;
    const [plan] = await clinic.carePlans.list();
    const [visit] = await clinic.appointments.list({ where: { patientId: plan!.patientId } });
    const seen = await desk(PatientDesk, 'receptionist').profile(plan!.patientId);
    expect(seen.documents).toBeUndefined();
    expect(JSON.stringify(seen)).not.toContain(plan!.text);
    expect(JSON.stringify(await desk(PatientDesk, 'nurse').profile(plan!.patientId))).toContain(plan!.text);
    const other = visit!.doctorId === 'demo-dr-rao' ? 'demo-dr-sheikh' : 'demo-dr-rao';
    const stranger = desk(PatientDesk, 'doctor', other);
    if (!(await stranger.search()).some((patient) => patient.id === plan!.patientId)) await expect(stranger.profile(plan!.patientId)).rejects.toThrow(/not yours/);
    expect(await clinic.auditLog.list({ where: { action: 'view', entity: 'patients', entityId: plan!.patientId } })).not.toEqual([]);
  });

  it('stops every message when consent is withdrawn at the desk', async () => {
    const { desk, clinic } = office;
    const reception = desk(PatientDesk, 'receptionist');
    const id = await reception.add(details);
    await reception.recordConsent(id, 'care', false);
    expect((await clinic.patients.get(id))?.optedOutAt).toBeDefined();
  });
});
