'use client';

import { Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { dayName, WEEK, type WeekRange } from './format';

const nextRange = (last: WeekRange | undefined): Omit<WeekRange, 'weekday'> => {
  if (!last) return { start: '09:00', end: '17:00' };
  const hour = Math.min(Number(last.end.slice(0, 2)) + 1, 22);
  return { start: `${String(hour).padStart(2, '0')}:00`, end: `${String(Math.min(hour + 2, 23)).padStart(2, '0')}:00` };
};

/** Times for each day of the week. The form gets them as one list in a hidden field. */
export function WeekHours({ name, title, hint, empty, initial }: { name: string; title: string; hint?: string; empty: string; initial: readonly WeekRange[] }) {
  const t = useTranslations('settings');
  const locale = useLocale();
  const titleId = useId();
  const [ranges, setRanges] = useState(() => [...initial].sort((a, b) => a.start.localeCompare(b.start)));
  const change = (index: number, changes: Partial<WeekRange>) => setRanges((all) => all.map((range, at) => (at === index ? { ...range, ...changes } : range)));
  return (
    <div role="group" aria-labelledby={titleId}>
      <p id={titleId} className="text-sm font-medium">
        {title}
      </p>
      {hint && <p className="text-muted text-xs">{hint}</p>}
      <input type="hidden" name={name} value={JSON.stringify(ranges)} />
      <ul className="divide-border mt-2 divide-y">
        {WEEK.map((weekday) => {
          const day = dayName(locale, weekday);
          const own = ranges.flatMap((range, index) => (range.weekday === weekday ? [{ ...range, index }] : []));
          return (
            <li key={weekday} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
              <span className="w-24 text-sm">{day}</span>
              {own.length === 0 && <span className="text-muted text-sm">{empty}</span>}
              {own.map((range) => (
                <span key={range.index} className="flex items-center gap-1.5">
                  <input type="time" required aria-label={t('startOn', { day })} className="border-border bg-background min-h-11 rounded-xl border px-2" value={range.start} onChange={(event) => change(range.index, { start: event.target.value })} />
                  <span aria-hidden>–</span>
                  <input type="time" required aria-label={t('endOn', { day })} className="border-border bg-background min-h-11 rounded-xl border px-2" value={range.end} onChange={(event) => change(range.index, { end: event.target.value })} />
                  <button type="button" aria-label={t('removeHours', { day })} className="text-muted hover:text-text flex size-11 items-center justify-center rounded-xl" onClick={() => setRanges((all) => all.filter((_, at) => at !== range.index))}>
                    <X aria-hidden className="size-4" />
                  </button>
                </span>
              ))}
              <button type="button" aria-label={`${day}: ${t('addHours')}`} className="text-link ml-auto flex min-h-11 items-center gap-1 text-sm" onClick={() => setRanges((all) => [...all, { weekday, ...nextRange(own.at(-1)) }])}>
                <Plus aria-hidden className="size-4" />
                {t('addHours')}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
