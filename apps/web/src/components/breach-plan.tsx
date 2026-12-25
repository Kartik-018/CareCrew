'use client';

import { Printer } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { formatter } from './format';

const HOUR_MS = 3_600_000;
/** Time limits: CERT-In Directions of 28 April 2022, and rule 7 of the Digital Personal Data Protection Rules, 2025. */
const STEPS = [
  { name: 'stop' },
  { name: 'note' },
  { name: 'cert', hours: 6, link: 'https://www.cert-in.org.in/' },
  { name: 'patients' },
  { name: 'board', hours: 72 },
  { name: 'learn' },
] as const;

/** What to do after a data breach, with the time limits worked out. `now` is India time, such as 2026-12-26T15:30. */
export function BreachPlan({ now }: { now: string }) {
  const t = useTranslations('privacy');
  const locale = useLocale();
  const [found, setFound] = useState(now);
  const foundAt = Date.parse(`${found}:00+05:30`);
  const time = formatter(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <label className="block text-sm font-medium">
        {t('breachFound')}
        <input type="datetime-local" className="field max-w-xs" value={found} onChange={(event) => setFound(event.target.value)} />
      </label>
      <ol className="mt-5 space-y-3">
        {STEPS.map((step, index) => (
          <li key={step.name} className="card flex gap-4">
            <span aria-hidden className="bg-primary text-on-primary flex size-9 shrink-0 items-center justify-center rounded-full font-semibold">
              {index + 1}
            </span>
            <div>
              <h3 className="font-semibold">
                {t(`breach_${step.name}`)}
                {'hours' in step && !Number.isNaN(foundAt) && <span className="text-emergency ml-2">{t('breachBy', { time: time.format(foundAt + step.hours * HOUR_MS) })}</span>}
              </h3>
              <p className="mt-1">{t(`breach_${step.name}_text`)}</p>
              {'link' in step && (
                <a href={step.link} target="_blank" rel="noreferrer" className="text-link mt-1 inline-flex min-h-11 items-center underline-offset-2 hover:underline print:hidden">
                  {t(`breach_${step.name}_link`)}
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="text-muted mt-4 text-sm">{t('breachNote')}</p>
      <button type="button" className="button-quiet mt-3 print:hidden" onClick={() => window.print()}>
        <Printer aria-hidden className="size-4" />
        {t('breachPrint')}
      </button>
    </>
  );
}
