import type { Pipeline, Services } from '@carecrew/agents';
import { DAY_MS, istDayAt, newId, type AdjustableClock, type Patient } from '@carecrew/core';
import type { MockSmsSender } from '@carecrew/notify';
import type { ClinicStore } from '@carecrew/store';
import { sampleReport } from './sample-report';

/** Something that happened at a time, in the order in which it is played. */
export interface Moment {
  at: Date;
  run: () => Promise<void>;
}

/** `patient` counts from the first patient without a sample chat. Their language goes round: English, Hinglish, Hindi. */
interface Scene {
  daysAgo: number;
  time: string;
  patient: number;
  /** What the clinic does before the patient writes. */
  clinic?: 'sends_report' | 'sends_bill' | 'gets_payment';
  says?: readonly string[];
}

/** Stand for the code that the patient got by SMS and their date of birth. */
const CODE = '{code}';
const BIRTH_DATE = '{birth date}';
const IDENTITY = [CODE, BIRTH_DATE];

/** Ordinary requests that the crew finishes alone. What needs staff is in the sample chats of the last three days. */
const WEEKS: Readonly<Record<string, readonly Scene[]>> = {
  'demo-clinic': [
    { daysAgo: 6, time: '09:20', patient: 0, says: ['Good morning, I need an appointment with the cardiologist', '1', 'Thank you'] },
    { daysAgo: 6, time: '10:05', patient: 1, says: ['kal Dr Rao ka appointment chahiye', '3'] },
    { daysAgo: 6, time: '10:40', patient: 9, clinic: 'sends_bill' },
    { daysAgo: 6, time: '11:10', patient: 2, says: ['बच्चों के डॉक्टर से मिलना है', '1'] },
    { daysAgo: 6, time: '12:30', patient: 3, says: ['What is the fee for Dr. Sheikh?', 'I want to book an appointment with Dr. Sheikh', '2'] },
    { daysAgo: 6, time: '16:15', patient: 4, says: ['Dr Rao ki waitlist mein naam likh do'] },
    { daysAgo: 6, time: '18:00', patient: 5, says: ['क्लिनिक का पता', 'डॉक्टर से मिलना है', 'General Medicine', '1', 'ठीक है'] },
    { daysAgo: 5, time: '09:45', patient: 6, clinic: 'sends_report', says: ['Please send my report', ...IDENTITY, 'Thank you'] },
    { daysAgo: 5, time: '10:30', patient: 1, says: ['appointment cancel karna hai'] },
    { daysAgo: 5, time: '10:50', patient: 4, says: ['haan'] },
    { daysAgo: 5, time: '11:20', patient: 10, clinic: 'sends_bill' },
    { daysAgo: 5, time: '13:10', patient: 12, says: ['Do you have parking?', 'What are the timings of Dr. Iyer?', 'Book an appointment with Dr. Iyer', '1', 'ok'] },
    { daysAgo: 5, time: '15:00', patient: 9, says: ['Please send the payment link'] },
    { daysAgo: 5, time: '15:20', patient: 9, clinic: 'gets_payment', says: ['Thank you'] },
    { daysAgo: 5, time: '19:30', patient: 13, says: ['skin doctor ka appointment chahiye', '2'] },
    { daysAgo: 4, time: '09:15', patient: 13, says: ['appointment ka time change karna hai', '3'] },
    { daysAgo: 4, time: '10:10', patient: 7, clinic: 'sends_report', says: ['report bhejo', ...IDENTITY] },
    { daysAgo: 4, time: '11:40', patient: 11, clinic: 'sends_bill' },
    { daysAgo: 4, time: '12:20', patient: 14, says: ['ईसीजी की फीस', 'मुझे डॉक्टर से मिलना है', '1', '2'] },
    { daysAgo: 4, time: '17:30', patient: 10, says: ['payment link bhejo'] },
    { daysAgo: 4, time: '17:45', patient: 10, clinic: 'gets_payment' },
    { daysAgo: 4, time: '18:20', patient: 15, says: ['Is cashless insurance available?', 'I need an appointment with Dr. Sheikh', '1', 'Thank you'] },
    { daysAgo: 3, time: '09:30', patient: 16, says: ['clinic ki timing', 'general doctor ka appointment chahiye', '3'] },
    { daysAgo: 3, time: '12:00', patient: 8, clinic: 'sends_report', says: ['रिपोर्ट भेज दीजिए', ...IDENTITY, 'धन्यवाद'] },
    { daysAgo: 2, time: '11:15', patient: 17, says: ['डॉक्टर से मिलना है', 'Paediatrics', '2', 'मेरा अपॉइंटमेंट कब है'] },
    { daysAgo: 2, time: '13:30', patient: 11, clinic: 'gets_payment' },
    { daysAgo: 1, time: '10:20', patient: 14, says: ['पार्किंग', 'धन्यवाद'] },
  ],
  'demo-lab': [
    { daysAgo: 5, time: '10:00', patient: 0, clinic: 'sends_report', says: ['Please send my report', ...IDENTITY, 'Thank you'] },
    { daysAgo: 4, time: '11:30', patient: 1, clinic: 'sends_report', says: ['thyroid test price', 'report bhejo', ...IDENTITY] },
    { daysAgo: 4, time: '16:00', patient: 2, clinic: 'sends_bill' },
    { daysAgo: 3, time: '09:40', patient: 3, says: ['What is the price of an ultrasound?', 'Book an appointment with Dr. Bose', '1'] },
    { daysAgo: 2, time: '12:10', patient: 2, clinic: 'gets_payment' },
    { daysAgo: 1, time: '10:30', patient: 4, clinic: 'sends_report', says: ['report bhejo', ...IDENTITY, 'thanks'] },
    { daysAgo: 1, time: '15:10', patient: 6, says: ['Do you collect samples from home?', 'full body checkup price', 'Thank you'] },
  ],
};

/** Staff mark the visits of the day in the evening. Every so often somebody did not come. */
const EVENING = '21:30';
const MISSED_EVERY = 9;
/** Patients answer the question about their visit twice a day. */
const ANSWER_TIMES = ['12:45', '20:10'];
const RATINGS = ['5', '4', '5', '5', '2', '5'];
const COMPLAINT = { en: 'The waiting time was long.', hi: 'बहुत देर इंतज़ार करना पड़ा।', hinglish: 'Bahut der wait karna pada.' };
const REPLY_GAP_MS = 40_000;

export interface Week {
  store: ClinicStore;
  clinicId: string;
  clinicName: string;
  patients: readonly Patient[];
  now: Date;
  /** The clock of the pipeline, which moves through the week. */
  clock: AdjustableClock;
  pipeline: Pipeline;
  files: Services['store']['files'];
  sms: MockSmsSender;
}

/** The past week of a clinic, for the real pipeline, so the figures, chats and logs are genuine. */
export function pastWeek({ store, clinicId, clinicName, patients, now, clock, pipeline, files, sms }: Week): Moment[] {
  const moments: Moment[] = [];
  const plan = (daysAgo: number, time: string, run: Moment['run']) => {
    const [hour, minute] = time.split(':').map(Number);
    moments.push({ at: istDayAt(now, -daysAgo, hour, minute), run });
  };
  const stamp = () => ({ id: newId(), clinicId, createdAt: clock.now().toISOString(), updatedAt: clock.now().toISOString() });
  let written = 0;
  const say = async ({ phone, dateOfBirth }: Patient, words: string) => {
    if (!phone) return;
    const text = words === CODE ? (sms.lastCode(phone)?.code ?? '') : words === BIRTH_DATE ? (dateOfBirth ?? '').split('-').reverse().join('-') : words;
    await pipeline.receive({ clinicId, from: phone, text, externalId: `week.${clinicId}.${written++}` });
    clock.advanceBy(REPLY_GAP_MS);
  };

  const events = {
    sends_report: async (patientId: string) => {
      const report = await store.reports.insert({ ...stamp(), patientId, title: 'Sample test', status: 'ready', fileKey: await files.put(clinicId, sampleReport(clinicName)) });
      await pipeline.outreach.reportReady(clinicId, report.id);
    },
    sends_bill: async (patientId: string) => {
      const [doctor] = await store.doctors.list({ limit: 1 });
      const bill = await store.invoices.insert({ ...stamp(), patientId, description: 'Consultation', amountPaise: doctor?.feePaise ?? 0, status: 'due', dueAt: new Date(clock.now().getTime() - DAY_MS).toISOString(), claimStatus: 'none' });
      await pipeline.outreach.schedulePaymentReminder(bill);
    },
    gets_payment: async (patientId: string) => {
      const paidAt = clock.now().toISOString();
      for (const { id } of await store.invoices.list({ where: { patientId, status: 'due' } })) {
        await pipeline.outreach.paymentReceived(await store.invoices.update(id, { status: 'paid', paidAt, updatedAt: paidAt }));
      }
    },
  };
  for (const { daysAgo, time, patient: index, clinic, says = [] } of WEEKS[clinicId] ?? []) {
    const patient = patients[index];
    if (!patient) continue;
    plan(daysAgo, time, async () => {
      if (clinic) await events[clinic](patient.id);
      for (const text of says) await say(patient, text);
      if (clinic !== 'sends_report') return;
      const viewedAt = clock.now().toISOString();
      for (const { id } of await store.reports.list({ where: { patientId: patient.id, status: 'shared' } })) await store.reports.update(id, { status: 'viewed', viewedAt, updatedAt: viewedAt });
    });
  }

  let [finished, rated] = [0, 0];
  for (const daysAgo of [6, 5, 4, 3, 2, 1, 0]) {
    plan(daysAgo, EVENING, async () => {
      const updatedAt = clock.now().toISOString();
      for (const visit of await store.appointments.list({ where: { status: 'booked' }, orderBy: 'startsAt' })) {
        if (visit.endsAt > updatedAt) continue;
        const isMissed = ++finished % MISSED_EVERY === 0;
        const marked = await store.appointments.update(visit.id, { status: isMissed ? 'no_show' : 'completed', updatedAt });
        await (isMissed ? pipeline.outreach.visitMissed(marked) : pipeline.outreach.visitCompleted(marked));
      }
    });
    for (const time of ANSWER_TIMES) {
      plan(daysAgo, time, async () => {
        for (const { patientId, pending } of await store.conversations.list()) {
          const patient = patients.find((item) => item.id === patientId);
          if (pending?.kind === 'rating' && patient) await say(patient, RATINGS[rated++ % RATINGS.length] ?? '5');
          else if (pending?.kind === 'feedback_comment' && patient) await say(patient, COMPLAINT[patient.language]);
        }
      });
    }
  }
  return moments;
}
