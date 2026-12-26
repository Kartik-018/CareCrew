import { DAY_MS, HOUR_MS, istDateKey, istDayAt, toIst, type Doctor, type Pending } from '@carecrew/core';
import { formatTime, wording } from '../wording';
import { inMs, isOpen, type AgentInput, type AgentResult, type Specialist } from './types';

const CHOICES = 3;
const SEARCH_DAYS = 7;
const MAX_VISITS = 5;
const CHOICE_VALID_MS = 2 * HOUR_MS;
const DOCTOR_CHOICE_VALID_MS = DAY_MS;
type SlotChoice = Extract<Pending, { kind: 'slot_choice' }>;

type Window = NonNullable<AgentInput['understanding']['window']>;

/** "Make it 7 pm" means 7 pm on the day that was talked about, unless that has passed. */
function onDayOf(window: Window | undefined, startsAt: string | undefined, now: Date): Window | undefined {
  if (!window?.anyDay || startsAt === undefined) return window;
  const { hour, minute } = toIst(window.from);
  const from = istDayAt(new Date(startsAt), 0, hour, minute);
  return from > now ? { from, until: istDayAt(from, 1), exact: true } : window;
}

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
  const offer = wording[isAsked ? 'offerSlots' : 'nextSlots'][language](doctor.name, list);
  return {
    reply: prefix + (isAsked ? offer : `${offer}\n${wording.waitlistHint[language]()}`),
    pending: {
      kind: 'slot_choice',
      doctorId: doctor.id,
      slots,
      replacesAppointmentId,
      asked: { from: window.from.toISOString(), until: window.until.toISOString() },
      expiresAt: inMs(now, CHOICE_VALID_MS),
    },
  };
}

/** Lists the doctors, and remembers a day or time the patient has already asked for. */
function askDoctor({ understanding: { window }, doctors, language, now }: AgentInput): AgentResult {
  const doctorIds = doctors.map((doctor) => doctor.id);
  return {
    reply: wording.askSpeciality[language](doctors.map((doctor, index) => `${index + 1}. ${doctor.name} (${doctor.speciality})`).join('\n')),
    quotes: { doctorIds },
    pending: { kind: 'which_doctor', doctorIds, asked: window && { from: window.from.toISOString(), until: window.until.toISOString(), exact: window.exact }, expiresAt: inMs(now, DOCTOR_CHOICE_VALID_MS) },
  };
}

const offerToBook = ({ language, now }: AgentInput): AgentResult => ({
  reply: wording.noAppointment[language](),
  pending: { kind: 'which_doctor', doctorIds: [], expiresAt: inMs(now, DOCTOR_CHOICE_VALID_MS) },
});

/** The answer to "Which doctor would you like to see?" or "Would you like to book one?" */
async function chooseDoctor(input: AgentInput, { doctorIds, asked }: Extract<Pending, { kind: 'which_doctor' }>): Promise<AgentResult | undefined> {
  const { understanding, doctors, language, now } = input;
  if (understanding.intent === 'no') return { reply: wording.noted[language]() };
  const id = understanding.choice === undefined ? understanding.doctorId : doctorIds[understanding.choice - 1];
  const doctor = doctors.find((item) => (id ? item.id === id : item.speciality === understanding.speciality));
  const window = understanding.window ?? (asked && asked.until > now.toISOString() ? { from: new Date(asked.from), until: new Date(asked.until), exact: asked.exact } : undefined);
  const next = { ...input, understanding: { ...understanding, window } };
  if (doctor) return offerSlots(next, doctor);
  return understanding.intent === 'yes' || understanding.choice !== undefined ? askDoctor(next) : undefined;
}

async function book(input: AgentInput, doctorId: string, startsAt: string, replaces?: string): Promise<AgentResult | undefined> {
  const { tools, language, doctors } = input;
  const doctor = doctors.find((item) => item.id === doctorId);
  if (!doctor) return undefined;
  const result = await tools.use('bookAppointment', { doctorId, startsAt });
  if ('taken' in result) return offerSlots({ ...input, understanding: {} }, doctor, replaces, `${wording.slotTaken[language]()}\n\n`);
  // The old visit is cancelled only after the new one is safe.
  if (replaces) await tools.use('cancelAppointment', { appointmentId: replaces });
  return { reply: wording.booked[language](doctor.name, formatTime(result.startsAt, language), String(result.token)), status: 'booked' };
}

function chosenSlot({ understanding: { intent, choice, window } }: AgentInput, pending: SlotChoice): string | undefined {
  return (
    (choice === undefined ? undefined : pending.slots[choice - 1]) ??
    (window?.exact ? pending.slots.find((slot) => slot === window.from.toISOString() || slot === onDayOf(window, slot, new Date(0))?.from.toISOString()) : undefined) ??
    (intent === 'yes' && pending.slots.length === 1 ? pending.slots[0] : undefined)
  );
}

interface Visit {
  appointmentId: string;
  doctorId: string;
  startsAt: string;
  token: number;
}

/** The visits a message is about: with the doctor it names, and on the day it names when there is one then. */
function meantVisits(visits: readonly Visit[], { understanding: { doctorId, speciality, window, intent }, doctors }: AgentInput): readonly Visit[] {
  const isNamed = ({ doctorId: id }: Visit) => (doctorId ? id === doctorId : doctors.find((item) => item.id === id)?.speciality === speciality);
  const named = speciality === undefined ? visits : visits.filter(isNamed);
  const among = named.length > 0 ? named : visits;
  // In "move it to Monday" the day is the new one.
  if (!window || intent === 'reschedule') return among;
  const day = istDateKey(window.from);
  const onDay = among.filter((visit) => istDateKey(new Date(visit.startsAt)) === day);
  return onDay.length > 0 ? onDay : among;
}

export const scheduler: Specialist = {
  id: 'scheduler',
  intents: ['book', 'reschedule', 'cannot_come', 'cancel', 'waitlist', 'my_visit', 'yes', 'no'],
  asks: ['slot_choice', 'which_doctor', 'waitlist_offer'],
  async handle(input) {
    const { understanding, tools, language, doctors, now } = input;
    const { intent } = understanding;
    const pending = input.pending && isOpen(input.pending, now) ? input.pending : undefined;
    if (pending?.kind === 'slot_choice') {
      const chosen = chosenSlot(input, pending);
      if (chosen) return book(input, pending.doctorId, chosen, pending.replacesAppointmentId);
      const last = pending.slots.at(-1);
      if (understanding.otherTimes && last) {
        const doctor = doctors.find((item) => item.id === pending.doctorId);
        const from = new Date(new Date(last).getTime() + 1);
        const window = understanding.window ?? { from, until: new Date(from.getTime() + SEARCH_DAYS * DAY_MS), exact: false };
        if (doctor) return offerSlots({ ...input, understanding: { window } }, doctor, pending.replacesAppointmentId);
      }
      if (intent === 'no') return { reply: wording.otherTime[language](), pending };
      const isSameDoctor = understanding.speciality === undefined || doctors.find((item) => item.id === pending.doctorId)?.speciality === understanding.speciality;
      // "Monday evening" after a list of times means another search with the same doctor.
      const asksOtherTime = (intent === undefined || intent === 'book') && understanding.window !== undefined && isSameDoctor;
      // A "yes" to three times does not say which one, so they are shown again.
      if (asksOtherTime || understanding.choice !== undefined || intent === 'yes') {
        const doctor = doctors.find((item) => item.id === pending.doctorId);
        const window = onDayOf(understanding.window, pending.slots[0], now) ?? (pending.asked && { from: new Date(pending.asked.from), until: new Date(pending.asked.until), exact: false });
        if (doctor) return offerSlots({ ...input, understanding: { window } }, doctor, pending.replacesAppointmentId);
      }
    }
    if (pending?.kind === 'which_doctor' && (intent === 'yes' || intent === 'no' || intent === 'book' || understanding.choice !== undefined)) {
      const result = await chooseDoctor(input, pending);
      if (result) return result;
    }
    const late = input.pending?.kind === 'slot_choice' && !pending && (intent === 'yes' || understanding.choice !== undefined) ? input.pending : undefined;
    if (late) {
      const doctor = doctors.find((item) => item.id === late.doctorId);
      return doctor && offerSlots({ ...input, understanding: {} }, doctor, late.replacesAppointmentId, `${wording.offerExpired[language]()}\n\n`);
    }
    if (pending?.kind === 'waitlist_offer' && (intent === 'yes' || intent === 'book' || intent === 'no')) {
      const accepted = intent !== 'no';
      const result = accepted ? await book(input, pending.doctorId, pending.slot) : { reply: wording.offerDeclined[language](), status: 'open' as const };
      await tools.use('settleOffer', { waitlistId: pending.waitlistId, accepted: accepted && result?.status === 'booked' });
      return result;
    }
    if (intent === 'yes' || intent === 'no' || intent === undefined) return undefined;

    if (intent === 'waitlist') {
      const doctorId = pending?.kind === 'slot_choice' ? pending.doctorId : (understanding.doctorId ?? doctors.find((item) => item.speciality === understanding.speciality)?.id);
      const doctor = doctors.find((item) => item.id === doctorId);
      if (!doctor) return undefined;
      const asked = (pending?.kind === 'slot_choice' ? pending.asked : undefined) ?? { from: now.toISOString(), until: inMs(now, SEARCH_DAYS * DAY_MS) };
      await tools.use('joinWaitlist', { doctorId: doctor.id, ...asked });
      return { reply: wording.waitlistJoined[language](doctor.name), status: 'open' };
    }

    const visits = intent === 'book' ? [] : meantVisits(await tools.use('upcomingVisits', {}), input);
    const [current] = visits;
    if (intent !== 'book' && !current) return offerToBook(input);
    const nameOf = (doctorId: string) => doctors.find((item) => item.id === doctorId)?.name ?? '';
    if (intent === 'my_visit' && current) {
      return { reply: visits.slice(0, MAX_VISITS).map((visit) => wording.booked[language](nameOf(visit.doctorId), formatTime(visit.startsAt, language), String(visit.token))).join('\n') };
    }
    if (visits.length > 1) {
      // Two visits with one doctor cannot be told apart by the name, so a person asks.
      if (new Set(visits.map((visit) => visit.doctorId)).size < visits.length) return undefined;
      return { reply: wording.whichVisit[language](visits.slice(0, MAX_VISITS).map((visit) => `${nameOf(visit.doctorId)}: ${formatTime(visit.startsAt, language)}`).join('\n')) };
    }
    if (intent === 'cancel' && current) {
      const cancelled = await tools.use('cancelAppointment', { appointmentId: current.appointmentId });
      return { reply: wording.cancelled[language](nameOf(cancelled.doctorId), formatTime(cancelled.startsAt, language)), status: 'open' };
    }
    if (intent === 'cannot_come' && current) {
      const doctor = doctors.find((item) => item.id === current.doctorId);
      if (!doctor) return undefined;
      // "Kal" in "kal nahi aa paunga" is the day of the visit, not the day the patient would like.
      const from = istDayAt(new Date(current.startsAt), 1);
      const later = { from, until: new Date(from.getTime() + SEARCH_DAYS * DAY_MS), exact: false };
      return offerSlots({ ...input, understanding: { window: later } }, doctor, current.appointmentId, `${wording.cannotCome[language]()}\n\n`);
    }
    const named = current?.doctorId ?? understanding.doctorId;
    const doctorId = named ?? (understanding.speciality ? undefined : await tools.use('lastDoctor', {}));
    const [only] = doctors.length === 1 && !understanding.speciality ? doctors : [];
    const doctor = only ?? doctors.find((item) => (doctorId ? item.id === doctorId : item.speciality === understanding.speciality));
    if (!doctor) return askDoctor(input);
    return offerSlots({ ...input, understanding: { ...understanding, window: onDayOf(understanding.window, current?.startsAt, now) } }, doctor, current?.appointmentId);
  },
};
