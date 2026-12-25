const localeOf = (locale: string) => (locale === 'hi' ? 'hi-IN' : 'en-IN');

/** Dates and times in India time, on the server and in the browser. */
export function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(localeOf(locale), { timeZone: 'Asia/Kolkata', ...options });
}

/** Monday first, as clinics plan their week. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
/** 1 January 2023 was a Sunday, which is weekday 0. */
export function dayName(locale: string, weekday: number, style: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat(localeOf(locale), { timeZone: 'UTC', weekday: style }).format(Date.UTC(2023, 0, 1 + weekday));
}

/** "17:00" as "5:00 pm". */
export function clockText(locale: string, time: string): string {
  return new Intl.DateTimeFormat(localeOf(locale), { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(`2023-01-01T${time}:00Z`));
}

export interface WeekRange {
  weekday: number;
  start: string;
  end: string;
}

/** "Mon to Sat, 9:00 am – 1:00 pm" for each time range, with days next to each other joined. */
export function weekText(locale: string, ranges: readonly WeekRange[]): string[] {
  const byTime = new Map<string, number[]>();
  for (const { weekday, start, end } of ranges) byTime.set(`${start}|${end}`, [...(byTime.get(`${start}|${end}`) ?? []), WEEK.findIndex((day) => day === weekday)]);
  return [...byTime].map(([time, days]) => {
    const groups: number[][] = [];
    for (const day of days.sort((a, b) => a - b)) {
      const last = groups.at(-1);
      if (last && last.at(-1) === day - 1) last.push(day);
      else groups.push([day]);
    }
    const name = (position: number | undefined) => dayName(locale, WEEK[position ?? 0] ?? 0, 'short');
    const dayText = groups.map((group) => (group.length > 1 ? `${name(group[0])}–${name(group.at(-1))}` : name(group[0]))).join(', ');
    const [start = '', end = ''] = time.split('|');
    return `${dayText}: ${clockText(locale, start)} – ${clockText(locale, end)}`;
  });
}
