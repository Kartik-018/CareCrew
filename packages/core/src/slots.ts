import type { Appointment, Doctor } from './entities';
import { fromIst, istDateKey, istDayAt, MINUTE_MS, toIst } from './time';

export interface Slot {
  doctorId: string;
  startsAt: Date;
  endsAt: Date;
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Free consultation times that start inside `from` to `until`, earliest first. Past times are never offered. */
export function freeSlots(doctor: Doctor, booked: readonly Appointment[], from: Date, until: Date, now: Date): Slot[] {
  if (!doctor.active) return [];
  const taken = booked.filter((appointment) => appointment.doctorId === doctor.id && appointment.status === 'booked');
  const slots: Slot[] = [];
  for (let day = istDayAt(from, 0); day < until; day = istDayAt(day, 1)) {
    if (doctor.leaveDays.includes(istDateKey(day))) continue;
    const date = toIst(day);
    for (const session of doctor.sessions.filter((item) => item.weekday === date.weekday)) {
      const end = minutesOf(session.hours.end);
      for (let start = minutesOf(session.hours.start); start + doctor.consultMinutes <= end; start += doctor.consultMinutes) {
        const finish = start + doctor.consultMinutes;
        const inBreak = session.breaks.some((pause) => start < minutesOf(pause.end) && finish > minutesOf(pause.start));
        const startsAt = fromIst(date.year, date.month, date.day, 0, start);
        const endsAt = new Date(startsAt.getTime() + doctor.consultMinutes * MINUTE_MS);
        const isTaken = taken.some((item) => item.startsAt < endsAt.toISOString() && item.endsAt > startsAt.toISOString());
        if (!inBreak && !isTaken && startsAt > now && startsAt >= from && startsAt < until) slots.push({ doctorId: doctor.id, startsAt, endsAt });
      }
    }
  }
  return slots.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
