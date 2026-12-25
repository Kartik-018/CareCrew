/** India has one time zone and no daylight saving, so a fixed offset is exact. */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export interface IstParts {
  year: number;
  /** 1 to 12 */
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 is Sunday */
  weekday: number;
}

export function toIst(date: Date): IstParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

export function fromIst(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - IST_OFFSET_MS);
}

/** The time `hour:minute` in India, `days` after the Indian calendar day that contains `date`. */
export function istDayAt(date: Date, days: number, hour = 0, minute = 0): Date {
  const { year, month, day } = toIst(date);
  return fromIst(year, month, day + days, hour, minute);
}

/** Calendar date in India as YYYY-MM-DD. */
export function istDateKey(date: Date): string {
  const { year, month, day } = toIst(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const DAY_STARTS = 9;
const DAY_ENDS = 20;

/** The same time if it is between 9 am and 8 pm in India, or else 9 am on the next possible day. */
export function inDaytime(date: Date): Date {
  const { hour } = toIst(date);
  if (hour < DAY_STARTS) return istDayAt(date, 0, DAY_STARTS);
  return hour >= DAY_ENDS ? istDayAt(date, 1, DAY_STARTS) : date;
}

/** Completed years between a YYYY-MM-DD date of birth and `on`, by the Indian calendar. */
export function ageOn(dateOfBirth: string, on: Date): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!match) throw new RangeError('Date of birth must be YYYY-MM-DD');
  const [birthYear, birthMonth, birthDay] = match.slice(1).map(Number) as [number, number, number];
  const today = toIst(on);
  const hadBirthday = today.month > birthMonth || (today.month === birthMonth && today.day >= birthDay);
  return today.year - birthYear - (hadBirthday ? 0 : 1);
}
