import { getTranslations } from 'next-intl/server';
import { brand } from '@carecrew/config/brand';
import { DEFAULT_RATES } from '@carecrew/core';
import { SetupDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { Allowed, Badge, Field } from '@/components/page-parts';
import { getRuntime, SERVICES } from '@/server/runtime';
import { saveRates } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export default async function ConnectionsPage() {
  const [{ connected, env }, t] = await Promise.all([getRuntime(), getTranslations()]);
  return (
    <Allowed permission="clinic.manage">
      {async () => {
        const rates = (await (await getDesk(SetupDesk)).clinic()).rates ?? DEFAULT_RATES;
        const prices = [
          { name: 'template', label: t('settings.rateTemplate'), paise: rates.template },
          { name: 'marketing', label: t('settings.rateMarketing'), paise: rates.marketing },
          { name: 'reply', label: t('settings.rateReply'), paise: rates.reply },
        ];
        return (
          <>
            <p className="text-muted mb-4">{t('settings.connectionsIntro')}</p>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {SERVICES.map((service) => (
                <li key={service} className="card flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">{t(`settings.service_${service}`)}</h2>
                    <Badge tone={connected[service] ? 'good' : 'plain'}>{t(connected[service] ? 'settings.connected' : 'settings.demoMode')}</Badge>
                  </div>
                  {(!connected[service] || service === 'ai') && <p className="mt-2">{connected.ai && service === 'ai' ? env.ANTHROPIC_MODEL : t(`settings.service_${service}_text`)}</p>}
                  {!connected[service] && (
                    <a href={`${brand.repository}/blob/main/BROWSER_SETUP.md#${service}`} target="_blank" rel="noreferrer" className="text-link mt-auto inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                      {t('settings.how')} <span className="sr-only">{t(`settings.service_${service}`)}</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <section className="card mt-6">
              <h2 className="text-lg font-semibold">{t('settings.ratesTitle')}</h2>
              <p className="text-muted mt-1 mb-4 text-sm">{t('settings.ratesHint')}</p>
              <ActionForm submit={t('staff.save')} run={saveRates} keep>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {prices.map((price) => (
                    <Field key={price.name} label={price.label}>
                      <input name={price.name} type="number" inputMode="decimal" className="field" required min={0} max={100} step="0.0001" defaultValue={price.paise / 100} />
                    </Field>
                  ))}
                  <Field label={t('settings.freeReplies')}>
                    <input name="freeReplies" type="number" inputMode="numeric" className="field" required min={0} step={1} defaultValue={rates.freeReplies} />
                  </Field>
                </div>
              </ActionForm>
            </section>
          </>
        );
      }}
    </Allowed>
  );
}
