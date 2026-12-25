import { Search } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { istDateKey } from '@carecrew/core';
import { PatientDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { Allowed, Badge, Empty, Fold, PageTitle } from '@/components/page-parts';
import { PatientFields } from '@/components/patient-fields';
import { Time } from '@/components/time';
import { addPatient } from '@/server/desk-actions';
import { getRuntime } from '@/server/runtime';
import { getDesk } from '@/server/staff';

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q }, { clock }, t] = await Promise.all([searchParams, getRuntime(), getTranslations()]);
  return (
    <>
      <PageTitle title={t('nav.patients')} intro={t('patients.intro')} />
      <Allowed permission="patients.view">
        {async () => {
          const desk = await getDesk(PatientDesk);
          const patients = await desk.search(typeof q === 'string' ? q : '');
          return (
            <>
              <form role="search" className="mb-4 flex gap-2">
                <input type="search" name="q" defaultValue={q} aria-label={t('patients.find')} placeholder={t('patients.findHint')} className="field mt-0 flex-1" />
                <button type="submit" className="button-primary">
                  <Search aria-hidden className="size-4" />
                  {t('patients.search')}
                </button>
              </form>
              {desk.allows('patients.edit') && (
                <Fold title={t('patients.add')}>
                  <ActionForm submit={t('patients.addSubmit')} run={addPatient}>
                    <PatientFields today={istDateKey(clock.now())} />
                    <p className="text-muted text-sm">{t('patients.addConsent')}</p>
                  </ActionForm>
                </Fold>
              )}
              {patients.length === 0 ? (
                <Empty>{t('patients.none')}</Empty>
              ) : (
                <ul className="card divide-border divide-y p-0!">
                  {patients.map((patient) => (
                    <li key={patient.id}>
                      <Link href={`/patients/${patient.id}`} className="hover:bg-background flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                        <span>
                          <span className="font-medium">{patient.name}</span>
                          <span className="text-muted block text-sm">
                            {patient.phone ?? t('staff.noPhone')}
                            {patient.age !== undefined && ` · ${t('patients.age', { age: patient.age })}`}
                          </span>
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          {patient.optedOut && <Badge tone="wait">{t('patients.optedOut')}</Badge>}
                          {patient.nextVisit && (
                            <span className="text-sm">
                              {t('patients.nextVisit')} <Time at={patient.nextVisit} />
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Allowed>
    </>
  );
}
