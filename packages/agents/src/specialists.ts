import { DAY_MS, HOUR_MS, istDayAt, type AgentId, type Conversation, type Doctor, type Language } from '@carecrew/core';
import type { ToolRunner } from './tools';
import type { Intent, Understanding } from './understand';
import { formatRupees, formatTime, wording } from './wording';

export interface AgentInput {
  understanding: Understanding;
  language: Language;
  now: Date;
  doctors: readonly Doctor[];
  pending: Conversation['pending'];
  tools: ToolRunner;
}

/** What an agent wants to happen. The pipeline checks the reply before anything is sent. */
export interface AgentResult {
  reply: string;
  pending?: Conversation['pending'];
  status?: Conversation['status'];
}

export interface Specialist {
  id: AgentId;
  intents: readonly Intent[];
  handle(input: AgentInput): Promise<AgentResult | undefined>;
}

const CHOICES = 3;
const SEARCH_DAYS = 7;
const CHOICE_VALID_MS = 2 * HOUR_MS;

async function offerSlots(input: AgentInput, doctor: Doctor, replacesAppointmentId?: string, prefix = ''): Promise<AgentResult> {
  const { understanding, now, tools, language } = input;
  const window = understanding.window ?? { from: now, until: new Date(now.getTime() + SEARCH_DAYS * DAY_MS), exact: false };
  const search = (from: Date, until: Date) =>
    tools.use('findSlots', { doctorId: doctor.id, from: from.toISOString(), until: until.toISOString(), limit: CHOICES });
  let slots = await search(window.from, window.until);
  const isAsked = slots.length > 0;
  // Nothing at the time asked for, such as a Sunday: offer the next times instead of a dead end.
  if (!isAsked) slots = await search(window.from, new Date(window.from.getTime() + SEARCH_DAYS * DAY_MS));
  if (slots.length === 0) return { reply: wording.noSlots[language](doctor.name) };
  const list = slots.map((slot, index) => `${index + 1}. ${formatTime(slot, language)}`).join('\n');
  return {
    reply: prefix + wording[isAsked ? 'offerSlots' : 'nextSlots'][language](doctor.name, list),
    pending: { kind: 'slot_choice', doctorId: doctor.id, slots, replacesAppointmentId, expiresAt: new Date(now.getTime() + CHOICE_VALID_MS).toISOString() },
  };
}

async function bookChoice(input: AgentInput, pending: NonNullable<Conversation['pending']>, startsAt: string): Promise<AgentResult | undefined> {
  const { tools, language, doctors } = input;
  const doctor = doctors.find((item) => item.id === pending.doctorId);
  if (!doctor) return undefined;
  const result = await tools.use('bookAppointment', { doctorId: doctor.id, startsAt });
  if ('taken' in result) return offerSlots({ ...input, understanding: {} }, doctor, pending.replacesAppointmentId, `${wording.slotTaken[language]()}\n\n`);
  // The old visit is cancelled only after the new one is safe.
  if (pending.replacesAppointmentId) await tools.use('cancelAppointment', { appointmentId: pending.replacesAppointmentId });
  return { reply: wording.booked[language](doctor.name, formatTime(result.startsAt, language), String(result.token)), status: 'booked' };
}

export const scheduler: Specialist = {
  id: 'scheduler',
  intents: ['book', 'reschedule', 'cancel', 'yes', 'no'],
  async handle(input) {
    const { understanding, pending, tools, language, doctors, now } = input;
    const { intent, choice, window } = understanding;
    if (pending && pending.expiresAt > now.toISOString()) {
      const chosen =
        (choice === undefined ? undefined : pending.slots[choice - 1]) ??
        (window?.exact ? pending.slots.find((slot) => slot === window.from.toISOString()) : undefined) ??
        (intent === 'yes' && pending.slots.length === 1 ? pending.slots[0] : undefined);
      if (chosen) return bookChoice(input, pending, chosen);
    }
    if (intent === 'yes' || intent === 'no' || intent === undefined) return undefined;

    const current = intent === 'book' ? undefined : await tools.use('nextAppointment', {});
    if (intent !== 'book' && !current) return { reply: wording.noAppointment[language]() };
    const nameOf = (doctorId: string) => doctors.find((item) => item.id === doctorId)?.name ?? '';
    if (intent === 'cancel' && current) {
      const cancelled = await tools.use('cancelAppointment', { appointmentId: current.appointmentId });
      return { reply: wording.cancelled[language](nameOf(cancelled.doctorId), formatTime(cancelled.startsAt, language)), status: 'open' };
    }
    const doctorId = current?.doctorId ?? understanding.doctorId;
    const matching = doctors.filter((item) => (doctorId ? item.id === doctorId : item.speciality === understanding.speciality));
    const [doctor] = matching;
    if (!doctor) return { reply: wording.askSpeciality[language]([...new Set(doctors.map((item) => `${item.name} (${item.speciality})`))].join(', ')) };
    return offerSlots(input, doctor, current?.appointmentId);
  },
};

export const frontDesk: Specialist = {
  id: 'front_desk',
  intents: ['greeting', 'thanks', 'fees', 'location', 'timings', 'discount'],
  async handle({ understanding, tools, language, doctors, now }) {
    switch (understanding.intent) {
      case 'greeting':
        return { reply: wording.greeting[language]() };
      case 'thanks':
        return { reply: wording.thanks[language]() };
      case 'discount':
        return { reply: wording.discountDraft[language]() };
      case 'fees': {
        const matching = doctors.filter((item) => !understanding.speciality || item.speciality === understanding.speciality);
        if (matching.length === 0) return undefined;
        return { reply: matching.map((item) => wording.fee[language](item.name, formatRupees(item.feePaise))).join('\n') };
      }
      case 'location': {
        const clinic = await tools.use('lookupClinic', {});
        return { reply: wording.address[language](clinic.name, clinic.address) };
      }
      case 'timings': {
        const clinic = await tools.use('lookupClinic', {});
        const dayName = new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });
        const todayIndex = new Date(now.getTime() + 5.5 * HOUR_MS).getUTCDay();
        const hours = clinic.hours.map((item) => `${dayName.format(istDayAt(now, item.weekday - todayIndex, 12))}: ${item.open} - ${item.close}`);
        return { reply: wording.hours[language](clinic.name, hours.join('\n')) };
      }
      default:
        return undefined;
    }
  },
};

export const specialists: readonly Specialist[] = [scheduler, frontDesk];
