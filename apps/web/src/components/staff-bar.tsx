import { Siren } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ROLES } from '@carecrew/core';
import { currentStaff, getOffice } from '@/server/staff';
import { Nav, type NavItem } from './nav';

/** Navigation for this role, with the emergency banner pinned on top of every page until someone acts. */
export async function StaffBar() {
  const [office, staff, t] = await Promise.all([getOffice(), currentStaff(), getTranslations('emergencies')]);
  const [emergencies, clinical, approvals] = await Promise.all([
    office.emergencies(),
    office.allows('clinical.view') ? office.clinicalInbox() : [],
    office.allows('approvals.decide') ? office.approvals() : [],
  ]);
  const open = emergencies.filter((alert) => alert.status !== 'closed');
  const urgent = open.filter((alert) => alert.status === 'active' && alert.level === 'emergency');
  const items: { name: NavItem; count?: number }[] = [
    { name: 'home' },
    ...(office.allows('patients.view') ? [{ name: 'inbox' as const }] : []),
    ...(office.allows('clinical.view') ? [{ name: 'clinical' as const, count: clinical.length }] : []),
    ...(office.allows('approvals.decide') ? [{ name: 'approvals' as const, count: approvals.length }] : []),
    { name: 'emergencies', count: open.length },
    { name: 'simulator' },
  ];
  return (
    <>
      <div role="alert" className="sticky top-0 z-10">
        {urgent.length > 0 && (
          <Link href="/emergencies" className="bg-emergency text-on-emergency flex min-h-12 items-center justify-center gap-3 px-4 py-2 font-semibold">
            <Siren aria-hidden className="size-5 shrink-0" />
            <span className="flex flex-wrap gap-x-3">
              {t('banner', { count: urgent.length })}
              <span className="underline">{t('see')}</span>
            </span>
          </Link>
        )}
      </div>
      <Nav items={items} role={staff.role} roles={ROLES} />
    </>
  );
}
