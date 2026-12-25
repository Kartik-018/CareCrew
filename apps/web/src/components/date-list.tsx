'use client';

import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { formatter } from './format';

/** Days off. The form gets them as one list in a hidden field. */
export function DateList({ name, initial, min }: { name: string; initial: readonly string[]; min: string }) {
  const t = useTranslations('settings');
  const locale = useLocale();
  const [days, setDays] = useState([...initial]);
  const [day, setDay] = useState('');
  const show = formatter(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(days)} />
      <p className="text-sm font-medium">{t('leave')}</p>
      {days.length === 0 && <p className="text-muted mt-1 text-sm">{t('noLeave')}</p>}
      <ul className="mt-2 flex flex-wrap gap-2">
        {days.map((item) => {
          const text = show.format(new Date(`${item}T06:00:00Z`));
          return (
            <li key={item} className="badge gap-1 py-0 pr-0 text-sm">
              {text}
              <button type="button" aria-label={t('removeDay', { day: text })} className="flex size-9 items-center justify-center" onClick={() => setDays((all) => all.filter((other) => other !== item))}>
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex items-center gap-2">
        <input type="date" aria-label={t('newDay')} min={min} className="border-border bg-background min-h-11 rounded-xl border px-3" value={day} onChange={(event) => setDay(event.target.value)} />
        <button
          type="button"
          className="button-quiet"
          disabled={day === ''}
          onClick={() => {
            setDays((all) => [...new Set([...all, day])].sort());
            setDay('');
          }}
        >
          {t('addDay')}
        </button>
      </div>
    </div>
  );
}
