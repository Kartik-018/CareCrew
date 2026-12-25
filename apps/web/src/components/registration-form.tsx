'use client';

import { CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition, type ReactNode } from 'react';
import { submitRegistration, type FormResult } from '@/server/patient-actions';

const ADULT_AGE = 18;


function isMinor(birthDate: string): boolean {
  if (!birthDate) return false;
  const adultOn = new Date(birthDate);
  adultOn.setFullYear(adultOn.getFullYear() + ADULT_AGE);
  return adultOn > new Date();
}

function Tick({ name, required = false, children }: { name: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2">
      <input type="checkbox" name={name} required={required} className="accent-primary mt-0.5 size-5 shrink-0" />
      <span className="text-sm">{children}</span>
    </label>
  );
}

export function RegistrationForm({ token, name, insurers, done, language, consentTexts }: { token: string; name: string; language: 'en' | 'hi'; insurers: string[]; done: boolean; consentTexts: { care: string; marketing: string; guardian: string } }) {
  const t = useTranslations('form');
  const [birthDate, setBirthDate] = useState('');
  const [result, setResult] = useState<FormResult | undefined>(done ? 'saved' : undefined);
  const [isPending, startTransition] = useTransition();

  if (result === 'saved') {
    return (
      <div className="card py-10 text-center" role="status">
        <CircleCheck aria-hidden className="text-success mx-auto size-10" />
        <p className="mt-3 text-lg font-medium">{t('thanks')}</p>
        <p className="text-muted mt-1">{t('close')}</p>
      </div>
    );
  }
  return (
    <form
      className="card space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(async () => setResult(await submitRegistration(token, form)));
      }}
    >
      <input type="hidden" name="language" value={language} />
      <label className="block text-sm font-medium">
        {t('name')}
        <input name="name" required minLength={2} maxLength={100} defaultValue={name} autoComplete="name" className="field" />
      </label>
      <label className="block text-sm font-medium">
        {t('birthDate')}
        <input type="date" name="birthDate" required value={birthDate} max={new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} min="1900-01-01" onChange={(event) => setBirthDate(event.target.value)} className="field" />
      </label>
      {isMinor(birthDate) && (
        <fieldset className="border-accent space-y-3 rounded-xl border p-4">
          <legend className="px-1 text-sm font-semibold">{t('guardian')}</legend>
          <label className="block text-sm font-medium">
            {t('guardianName')}
            <input name="guardianName" required minLength={2} maxLength={100} className="field" />
          </label>
          <Tick name="guardianAgrees" required>
            {consentTexts.guardian}
          </Tick>
        </fieldset>
      )}
      <label className="block text-sm font-medium">
        {t('insurer')}
        <select name="insurer" className="field">
          <option value="">{t('noInsurer')}</option>
          {insurers.map((insurer) => (
            <option key={insurer}>{insurer}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        {t('files')}
        <input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png" className="field py-2" />
        <span className="text-muted mt-1 block text-xs font-normal">{t('filesHint')}</span>
      </label>
      <div>
        <p className="text-sm">{consentTexts.care}</p>
        <Tick name="marketing">
          {consentTexts.marketing} <span className="text-muted">{t('optional')}</span>
        </Tick>
      </div>
      <button type="submit" className="button-primary w-full" disabled={isPending}>
        {t('send')}
      </button>
      <p role="alert" className={result ? 'border-warning border-l-4 pl-3 text-sm' : 'hidden'}>
        {result && t(`problem_${result}`)}
      </p>
    </form>
  );
}
