import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SetupDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { Field } from '@/components/page-parts';
import { WeekHours } from '@/components/week-hours';
import { saveClinic } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export async function ClinicSection() {
  const [desk, t] = await Promise.all([getDesk(SetupDesk), getTranslations('settings')]);
  const clinic = await desk.clinic();
  return (
    <>
      <div className="card">
        <ActionForm submit={(await getTranslations('staff'))('save')} run={saveClinic} keep>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('name')}>
              <input name="name" className="field" required maxLength={100} defaultValue={clinic.name} />
            </Field>
            <Field label={t('phone')} hint={t('phoneHint')}>
              <input name="phone" type="tel" inputMode="tel" className="field" required defaultValue={clinic.phone} />
            </Field>
            <Field label={t('address')}>
              <input name="address" className="field" required maxLength={300} defaultValue={clinic.address} />
            </Field>
            <Field label={t('city')}>
              <input name="city" className="field" required maxLength={100} defaultValue={clinic.city} />
            </Field>
          </div>
          <fieldset>
            <legend className="text-lg font-semibold">{t('emergencyTitle')}</legend>
            <p className="text-muted mt-1 mb-3 text-sm">{t('emergencyHint')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('emergency')}>
                <input name="emergency" type="tel" inputMode="tel" className="field" maxLength={20} defaultValue={clinic.emergencyNumbers.emergency} />
              </Field>
              <Field label={t('ambulance')}>
                <input name="ambulance" type="tel" inputMode="tel" className="field" maxLength={20} defaultValue={clinic.emergencyNumbers.ambulance} />
              </Field>
            </div>
          </fieldset>
          <WeekHours name="hours" title={t('hoursTitle')} empty={t('closed')} initial={clinic.hours.map(({ weekday, open, close }) => ({ weekday, start: open, end: close }))} />
          <Field label={t('review')} hint={t('reviewHint')}>
            <input name="reviewLink" type="url" className="field" placeholder="https://" defaultValue={clinic.reviewLink} />
          </Field>
        </ActionForm>
      </div>
      <section className="card mt-5">
        <h2 className="text-lg font-semibold">{t('languagesTitle')}</h2>
        <p className="mt-1">{t('languagesText')}</p>
        <Link href="/agents" className="text-link mt-1 inline-flex min-h-11 items-center underline-offset-2 hover:underline">
          {t('languagesLink')}
        </Link>
      </section>
    </>
  );
}
