'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { findPatients } from '@/server/desk-actions';

const PAUSE_MS = 200;
type Found = Awaited<ReturnType<typeof findPatients>>[number];

/** Finds a patient by name or number. The form gets their id in `patientId`. */
export function PatientPicker() {
  const t = useTranslations('patients');
  const id = useId();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<Found>();
  const [found, setFound] = useState<Found[]>([]);

  useEffect(() => {
    if (chosen || query.trim().length < 2) return;
    let isCurrent = true;
    const timer = setTimeout(() => {
      findPatients(query).then(
        (patients) => isCurrent && setFound(patients),
        () => isCurrent && setFound([]),
      );
    }, PAUSE_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [query, chosen]);

  const matches = !chosen && query.trim().length >= 2 ? found : [];
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {t('patient')}
      </label>
      <input type="hidden" name="patientId" value={chosen?.id ?? ''} />
      <input
        id={id}
        className="field"
        autoComplete="off"
        required
        placeholder={t('findHint')}
        value={chosen ? [chosen.name, chosen.phone].filter(Boolean).join(' · ') : query}
        onChange={(event) => {
          setQuery(chosen ? '' : event.target.value);
          setChosen(undefined);
        }}
      />
      {matches.length > 0 && (
        <ul aria-label={t('matches')} className="border-border bg-surface mt-1 max-h-64 overflow-y-auto rounded-xl border">
          {matches.map((patient) => (
            <li key={patient.id}>
              <button type="button" className="hover:bg-background flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 px-3 py-2 text-left text-sm" onClick={() => setChosen(patient)}>
                <span className="font-medium">{patient.name}</span>
                <span className="text-muted">{patient.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
