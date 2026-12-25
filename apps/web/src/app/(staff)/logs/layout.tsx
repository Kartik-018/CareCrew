import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/page-parts';
import { Tabs } from '@/components/tabs';
import { getOffice } from '@/server/staff';

export default async function LogsLayout({ children }: { children: ReactNode }) {
  const [office, t] = await Promise.all([getOffice(), getTranslations()]);
  if (!office.allows('logs.view')) return children;
  return (
    <>
      <PageTitle title={t('nav.logs')} intro={t('logs.intro')} />
      <Tabs
        label={t('nav.logs')}
        items={[
          { href: '/logs', label: t('logs.tab_runs') },
          { href: '/logs/jobs', label: t('logs.tab_jobs') },
        ]}
      />
      {children}
    </>
  );
}
