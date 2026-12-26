import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { DAY_MS, istDateKey } from '@carecrew/core';
import { CareDesk } from '@carecrew/office';
import { ActionForm, ConfirmButton } from '@/components/actions';
import { Allowed, Badge, Empty, Field, Fold, LatestOnly, PageTitle } from '@/components/page-parts';
import { PatientPicker } from '@/components/patient-picker';
import { Time } from '@/components/time';
import { addCarePlan, stopCarePlan } from '@/server/desk-actions';
import { getRuntime } from '@/server/runtime';
import { getDesk } from '@/server/staff';

export default async function CarePage() {
  const [{ clock }, t] = await Promise.all([getRuntime(), getTranslations()]);
  const now = clock.now();
  return (
    <>
      <PageTitle title={t('nav.care')} intro={t('care.intro')} />
      <Allowed permission="appointments.view">
        {async () => {
          const desk = await getDesk(CareDesk);
          const plans = await desk.list();
          const groups = [
            { name: 'planned' as const, plans: plans.filter((plan) => plan.status === 'scheduled') },
            { name: 'finished' as const, plans: plans.filter((plan) => plan.status !== 'scheduled') },
          ].filter((group) => group.plans.length > 0);
          return (
            <>
              {desk.allows('care_plans.write') && (
                <Fold title={t('care.add')}>
                  <ActionForm submit={t('care.addSubmit')} run={addCarePlan}>
                    <PatientPicker />
                    <Field label={t('care.kind')}>
                      <select name="kind" className="field">
                        {(['follow_up', 'vaccination', 'care_reminder'] as const).map((kind) => (
                          <option key={kind} value={kind}>
                            {t(`care.${kind}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('care.text')} hint={t('care.textHint')}>
                      <textarea name="text" className="field min-h-20 py-2" required maxLength={500} />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label={t('care.date')}>
                        <input name="date" type="date" className="field" required min={istDateKey(now)} defaultValue={istDateKey(new Date(now.getTime() + 7 * DAY_MS))} />
                      </Field>
                      <Field label={t('care.time')}>
                        <input name="time" type="time" className="field" required defaultValue="10:00" min="09:00" max="20:00" />
                      </Field>
                      <Field label={t('care.repeat')} hint={t('care.repeatHint')}>
                        <input name="repeatDays" type="number" inputMode="numeric" className="field" min={1} max={365} />
                      </Field>
                    </div>
                  </ActionForm>
                </Fold>
              )}
              {groups.length === 0 && <Empty>{t('care.none')}</Empty>}
              {groups.map((group) => (
                <section key={group.name} className="mb-7">
                  <h2 className="mb-3 text-xl font-semibold">{t(`care.${group.name}`)}</h2>
                  <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {group.plans.map((plan) => (
                      <li key={plan.id} className="card">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/patients/${plan.patient.id}`} className="hover:text-primary font-medium">
                            {plan.patient.name}
                          </Link>
                          <Badge tone={plan.overdue ? 'wait' : plan.status === 'done' || plan.status === 'sent' ? 'good' : 'plain'}>{t(plan.overdue ? 'care.overdue' : `care.status_${plan.status}`)}</Badge>
                        </div>
                        <p className="text-muted text-sm">
                          {t(`care.${plan.kind}`)} · {plan.doctorName}
                        </p>
                        {plan.text && <p className="border-accent my-2 border-l-4 pl-3 text-sm">{plan.text}</p>}
                        <p className="text-sm">
                          <Time at={plan.dueAt} />
                          {plan.repeatDays !== undefined && <span className="text-muted text-xs"> · {t('care.repeats', { count: plan.repeatDays })}</span>}
                        </p>
                        {plan.overdue && <p className="mt-2 text-sm">{t('care.overdueHint')}</p>}
                        {plan.status === 'scheduled' && (
                          <div className="mt-2">
                            <ConfirmButton label={t('care.stop')} question={t('care.stopSure')} confirm={t('care.stop')} run={stopCarePlan.bind(null, plan.id)} />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {group.name === 'finished' && <LatestOnly shown={group.plans.length} />}
                </section>
              ))}
            </>
          );
        }}
      </Allowed>
    </>
  );
}
