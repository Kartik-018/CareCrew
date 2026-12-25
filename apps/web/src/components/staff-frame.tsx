import { Siren } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ROLES } from '@carecrew/core';
import { getRuntime } from '@/server/runtime';
import { getOffice, signedIn } from '@/server/staff';
import { Nav, type NavLink } from './nav';

/** Navigation for this role, with the emergency banner pinned on top of every page until someone acts. */
export async function StaffFrame({ children }: { children: ReactNode }) {
  // Sends anyone who is not signed in to the sign-in page.
  const office = await getOffice();
  const [{ env }, person, t] = await Promise.all([getRuntime(), signedIn(), getTranslations('emergencies')]);
  if (!person) return null;
  const seesPatients = office.allows('patients.view');
  const seesVisits = office.allows('appointments.view');
  const { emergencies, urgent, clinical, approvals } = await office.waiting();

  const all: (NavLink & { show: boolean })[] = [
    { name: 'home', show: true },
    { name: 'inbox', show: seesPatients },
    { name: 'clinical', show: office.allows('clinical.view'), count: clinical },
    { name: 'approvals', show: office.allows('approvals.decide'), count: approvals },
    { name: 'emergencies', show: true, count: emergencies },
    { name: 'calendar', show: seesVisits, startsGroup: true },
    { name: 'patients', show: seesPatients },
    { name: 'reports', show: office.allows('reports.view_status') },
    { name: 'care', show: seesPatients && seesVisits },
    { name: 'bills', show: office.allows('billing.manage') },
    { name: 'feedback', show: office.allows('feedback.view') },
    { name: 'agents', show: office.allows('agents.manage'), startsGroup: true },
    { name: 'knowledge', show: office.allows('knowledge.manage') },
    { name: 'templates', show: office.allows('knowledge.manage') },
    { name: 'privacy', show: office.allows('privacy.manage') },
    { name: 'logs', show: office.allows('logs.view') },
    { name: 'settings', show: office.allows('clinic.manage') },
    { name: 'simulator', show: env.DEMO_MODE, startsGroup: true },
  ];
  return (
    <>
      <div role="alert" className="sticky top-0 z-10">
        {urgent > 0 && (
          <Link href="/emergencies" className="bg-emergency text-on-emergency flex min-h-12 items-center justify-center gap-3 px-4 py-2 font-semibold">
            <Siren aria-hidden className="size-5 shrink-0" />
            <span className="flex flex-wrap gap-x-3">
              {t('banner', { count: urgent })}
              <span className="underline">{t('see')}</span>
            </span>
          </Link>
        )}
      </div>
      <div className="lg:flex">
        <Nav items={all.filter((item) => item.show).map(({ name, count, startsGroup }) => ({ name, count, startsGroup }))} name={person.name} role={person.staff.role} demoRoles={env.DEMO_MODE ? ROLES : []} isBelowBanner={urgent > 0} />
        <main id="content" className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </>
  );
}
