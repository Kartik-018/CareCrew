import { getTranslations } from 'next-intl/server';
import type { PatientProfile } from '@carecrew/office';
import { Field } from './page-parts';

/** The inputs for a new or existing patient. */
export async function PatientFields({ patient, today }: { patient?: PatientProfile; today: string }) {
  const t = await getTranslations('patients');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('name')}>
        <input name="name" className="field" required minLength={2} maxLength={100} defaultValue={patient?.name} />
      </Field>
      <Field label={t('phone')} hint={t('phoneHint')}>
        <input name="phone" type="tel" inputMode="tel" className="field" required defaultValue={patient?.phone} />
      </Field>
      <Field label={t('birthDate')}>
        <input name="dateOfBirth" type="date" className="field" min="1900-01-01" max={today} defaultValue={patient?.dateOfBirth} />
      </Field>
      <Field label={t('language')}>
        <select name="language" className="field" defaultValue={patient?.language ?? 'hinglish'}>
          <option value="hinglish">Hinglish</option>
          <option value="hi">हिन्दी</option>
          <option value="en">English</option>
        </select>
      </Field>
      <Field label={t('insurer')}>
        <input name="insurer" className="field" maxLength={100} defaultValue={patient?.insurer} />
      </Field>
      <Field label={t('guardianName')} hint={t('guardianHint')}>
        <input name="guardianName" className="field" maxLength={100} defaultValue={patient?.guardian?.name} />
      </Field>
      <Field label={t('guardianPhone')} hint={t('guardianPhoneHint')}>
        <input name="guardianPhone" type="tel" inputMode="tel" className="field" defaultValue={patient?.guardian?.phone} />
      </Field>
    </div>
  );
}
