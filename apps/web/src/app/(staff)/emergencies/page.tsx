import { Phone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ActionButton, TextAction } from '@/components/actions';
import { Empty, PageTitle } from '@/components/page-parts';
import { Time } from '@/components/time';
import { getOffice } from '@/server/staff';
import { acknowledgeAction, closeEmergencyAction } from '@/server/staff-actions';

export default async function EmergenciesPage() {
  const [office, t] = await Promise.all([getOffice(), getTranslations()]);
  const alerts = await office.emergencies();
  const open = alerts.filter((alert) => alert.status !== 'closed');
  const closed = alerts.filter((alert) => alert.status === 'closed');
  return (
    <>
      <PageTitle title={t('nav.emergencies')} intro={t('emergencies.intro')} />
      <h2 className="mb-3 text-xl font-semibold">{t('emergencies.active')}</h2>
      {open.length === 0 ? (
        <Empty>{t('emergencies.noneActive')}</Empty>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {open.map((alert) => (
            <li key={alert.id} className={`card border-2 ${alert.level === 'emergency' ? 'border-emergency' : 'border-warning'}`}>
              <div className="flex flex-wrap justify-between gap-2">
                <p className="text-lg font-semibold">{alert.patient.name}</p>
                <Time at={alert.at} />
              </div>
              {alert.level === 'gentle' && <p className="text-sm font-medium">{t('emergencies.gentle')}</p>}
              {alert.byAi && <p className="text-muted text-sm">{t('emergencies.byAi')}</p>}
              <blockquote className="my-3 text-lg">{alert.text}</blockquote>
              <div className="mb-4 flex flex-wrap gap-2">
                <a href={`tel:${alert.patient.phone}`} className="button-primary">
                  <Phone aria-hidden className="size-4" />
                  {t('emergencies.call', { phone: alert.patient.phone })}
                </a>
                {alert.status === 'active' ? <ActionButton label={t('emergencies.acknowledge')} run={acknowledgeAction.bind(null, alert.id)} /> : <p className="self-center text-sm">{t('emergencies.acknowledged')}</p>}
              </div>
              <TextAction label={t('emergencies.note')} submit={t('emergencies.close')} primary={false} run={closeEmergencyAction.bind(null, alert.id)} />
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 mb-3 text-xl font-semibold">{t('emergencies.past')}</h2>
      {closed.length === 0 ? (
        <Empty>{t('emergencies.nonePast')}</Empty>
      ) : (
        <ul className="card divide-border divide-y p-0 sm:p-0">
          {closed.map((alert) => (
            <li key={alert.id} className="px-4 py-3">
              <p className="font-medium">{alert.patient.name}</p>
              <p className="text-sm">{alert.closingNote}</p>
              <Time at={alert.at} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
