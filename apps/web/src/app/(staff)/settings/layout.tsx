import { ListChecks } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/page-parts';
import { Tabs } from '@/components/tabs';
import { getOffice } from '@/server/staff';

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const [office, t] = await Promise.all([getOffice(), getTranslations()]);
  if (!office.allows('clinic.manage')) return children;
  const isAdmin = office.allows('staff.manage');
  const tabs = [
    { href: '/settings', label: t('settings.tab_clinic'), show: true },
    { href: '/settings/doctors', label: t('settings.tab_doctors'), show: true },
    { href: '/settings/staff', label: t('settings.tab_staff'), show: isAdmin },
    { href: '/settings/connections', label: t('settings.tab_connections'), show: true },
    { href: '/settings/data', label: t('settings.tab_data'), show: office.allows('privacy.manage') },
  ];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <PageTitle title={t('nav.settings')} />
        {isAdmin && (
          <Link href="/onboarding" className="button-quiet">
            <ListChecks aria-hidden className="size-4" />
            {t('settings.guide')}
          </Link>
        )}
      </div>
      <Tabs label={t('nav.settings')} items={tabs.filter((tab) => tab.show).map(({ href, label }) => ({ href, label }))} />
      {children}
    </>
  );
}
