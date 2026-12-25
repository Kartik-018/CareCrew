import { getTranslations } from 'next-intl/server';
import { MIN_RETENTION_DAYS } from '@carecrew/core';
import { PrivacyDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { Allowed, Field } from '@/components/page-parts';
import { ConsentTextsSection } from '@/components/sections/consent-texts';
import { saveRetention } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export default async function ConsentPage() {
  const t = await getTranslations();
  return (
    <Allowed permission="privacy.manage">
      {async () => {
        const desk = await getDesk(PrivacyDesk);
        const [summary, clinic] = await Promise.all([desk.consents(), desk.clinic()]);
        const numbers = [
          { label: t('privacy.patients'), value: summary.patients },
          { label: t('privacy.agreedCare'), value: summary.agreed.care },
          { label: t('privacy.agreedMarketing'), value: summary.agreed.marketing },
          { label: t('privacy.guardians'), value: summary.agreed.guardian },
          { label: t('privacy.stopped'), value: summary.optedOut },
          { label: t('privacy.onHold'), value: summary.onHold },
        ];
        return (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {numbers.map((item) => (
                <div key={item.label} className="card flex flex-col-reverse justify-end">
                  <dt className="text-muted mt-1 text-sm">{item.label}</dt>
                  <dd className="text-2xl font-semibold">{item.value}</dd>
                </div>
              ))}
            </dl>
            <section className="card">
              <h2 className="mb-3 text-xl font-semibold">{t('privacy.retention')}</h2>
              <ActionForm submit={t('staff.save')} run={saveRetention} keep>
                <Field label={t('privacy.retentionDays')} hint={t('privacy.retentionHint')}>
                  <input name="days" type="number" inputMode="numeric" className="field max-w-xs" required min={MIN_RETENTION_DAYS} max={36_500} defaultValue={clinic.retentionDays} />
                </Field>
              </ActionForm>
            </section>
            <ConsentTextsSection />
          </div>
        );
      }}
    </Allowed>
  );
}
