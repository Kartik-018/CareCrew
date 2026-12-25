import { DAY_MS, HOUR_MS, type Doctor, type Pending } from '@carecrew/core';
import { formatTime, wording } from '../wording';
import { inMs, isOpen, type AgentInput, type AgentResult, type Specialist } from './types';

const CHOICES = 3;
const SEARCH_DAYS = 7;
const CHOICE_VALID_MS = 2 * HOUR_MS;
type SlotChoice = Extract<Pending, { kind: 'slot_choice' }>;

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
    (window?.exact ? pending.slots.find((slot) => slot === window.from.toISOString()) : undefined) ??
    (intent === 'yes' && pending.slots.length === 1 ? pending.slots[0] : undefined)
  );
}

export const scheduler: Specialist = {
  id: 'scheduler',
  intents: ['book', 'reschedule', 'cancel', 'waitlist', 'yes', 'no'],
  asks: ['slot_choice', 'waitlist_offer'],
  async handle(input) {
    const { understanding, tools, language, doctors, now } = input;
    const { intent } = understanding;
    const pending = input.pending && isOpen(input.pending, now) ? input.pending : undefined;
    if (pending?.kind === 'slot_choice') {
      const chosen = chosenSlot(input, pending);
      if (chosen) return book(input, pending.doctorId, chosen, pending.replacesAppointmentId);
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

    const current = intent === 'book' ? undefined : await tools.use('nextAppointment', {});
    if (intent !== 'book' && !current) return { reply: wording.noAppointment[language]() };
    if (intent === 'cancel' && current) {
      const cancelled = await tools.use('cancelAppointment', { appointmentId: current.appointmentId });
      const name = doctors.find((item) => item.id === cancelled.doctorId)?.name ?? '';
      return { reply: wording.cancelled[language](name, formatTime(cancelled.startsAt, language)), status: 'open' };
    }
    const named = current?.doctorId ?? understanding.doctorId;
    const doctorId = named ?? (understanding.speciality ? undefined : await tools.use('lastDoctor', {}));
    const doctor = doctors.find((item) => (doctorId ? item.id === doctorId : item.speciality === understanding.speciality));
    if (!doctor) return { reply: wording.askSpeciality[language](doctors.map((item) => `${item.name} (${item.speciality})`).join(', ')) };
    return offerSlots(input, doctor, current?.appointmentId);
  },
};
