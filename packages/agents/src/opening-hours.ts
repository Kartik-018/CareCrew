import { istDayAt, toIst, type Language } from '@carecrew/core';
import { LOCALE } from './wording';

export interface OpenTime {
  weekday: number;
  /** "09:00" */
  start: string;
  end: string;
}

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/**
 * One line for each run of days with the same times: "Monday - Saturday: 9:00 am - 9:00 pm".
 * With `only`, the line of that weekday. `none` is the word for a day without any times.
 */
export function hoursText(times: readonly OpenTime[], language: Language, now: Date, none: string, only?: number): string {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[language], { timeZone: 'Asia/Kolkata', ...options }).format(date);
  const dayName = (weekday: number) => format(istDayAt(now, weekday - toIst(now).weekday, 12), { weekday: 'long' });
  const clock = (time: string) => format(istDayAt(now, 0, Number(time.slice(0, 2)), Number(time.slice(3))), { hour: 'numeric', minute: '2-digit' });
  const lines: { first: number; last: number; text: string }[] = [];
  for (const weekday of only === undefined ? MONDAY_FIRST : [only]) {
    const open = times.filter((item) => item.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
    const text = open.length === 0 ? none : open.map(({ start, end }) => `${clock(start)} - ${clock(end)}`).join(', ');
    const line = lines.at(-1);
    if (line?.text === text) line.last = weekday;
    else lines.push({ first: weekday, last: weekday, text });
  }
  return lines.map(({ first, last, text }) => `${dayName(first)}${first === last ? '' : ` - ${dayName(last)}`}: ${text}`).join('\n');
}
