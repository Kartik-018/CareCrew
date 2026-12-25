import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { fixedClock, fromIst, type Doctor } from '@carecrew/core';
import { InMemoryStore } from '@carecrew/store';
import { Pipeline } from '../src/index';

const CLINIC = 'c1';
const PHONE = '+919000000001';
const stamp = { clinicId: CLINIC, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const doctor = (id: string, name: string, speciality: string): Doctor => ({
  ...stamp,
  id,
  name,
  speciality,
  consultMinutes: 15,
  feePaise: 60_000,
  sessions: everyDay.map((weekday) => ({ weekday, hours: { start: '17:00', end: '20:00' }, breaks: [] })),
  leaveDays: [],
  active: true,
});

/** A synthetic clinic on Friday 25 December 2026 at 6 pm, with a phone to write from. */
export async function openClinic() {
  const memory = new InMemoryStore();
  const store = memory.forClinic(CLINIC);
  await store.clinics.insert({
    ...stamp,
    id: CLINIC,
    name: 'Demo Clinic',
    kind: 'clinic',
    city: 'Demo City',
    address: '1 Example Road',
    phone: '+917900000000',
    emergencyNumbers: { ambulance: '108' },
    hours: everyDay.map((weekday) => ({ weekday, open: '09:00', close: '20:00' })),
    consentTexts: { care: 'Care messages', marketing: 'Offers', guardian: 'Guardian agreement' },
    retentionDays: 365,
  });
  await store.doctors.insert(doctor('d1', 'Dr. Anika Rao', 'Dermatology'));
  await store.doctors.insert(doctor('d2', 'Dr. Sameer Kulkarni', 'Cardiology'));
  for (const language of ['en', 'hi', 'hinglish'] as const) {
    await store.templates.insert({ ...stamp, id: `t-${language}`, name: 'appointment_reminder', language, category: 'utility', body: '{{1}}', approval: 'approved' });
  }
  const clock = fixedClock(fromIst(2026, 12, 25, 18));
  const channel = new SimulatedWhatsAppChannel();
  const errors: unknown[] = [];
  const pipeline = new Pipeline({ store: memory, clock, channel, onError: (error) => errors.push(error) });
  let count = 0;
  /** Sends a message as the patient and returns only the new replies. */
  const say = async (text: string, from = PHONE) => {
    const before = channel.sent.length;
    await pipeline.receive({ clinicId: CLINIC, from, text, externalId: `in.${++count}`, profileName: 'Demo Patient' });
    return channel.sent.slice(before).map((message) => message.text);
  };
  const patient = async (phone = PHONE) => (await store.patients.list({ where: { phone } }))[0]!;
  return { store, clock, channel, pipeline, say, patient, errors, clinicId: CLINIC, phone: PHONE };
}
