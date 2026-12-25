import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PageTitle } from '@/components/page-parts';
import { Tabs } from '@/components/tabs';
import { getOffice } from '@/server/staff';

export default async function PrivacyLayout({ children }: { children: ReactNode }) {
  const [office, t] = await Promise.all([getOffice(), getTranslations()]);
  if (!office.allows('privacy.manage')) return children;
  return (
    <>
      <PageTitle title={t('nav.privacy')} intro={t('privacy.intro')} />
      <Tabs
        label={t('nav.privacy')}
        items={[
          { href: '/privacy', label: t('privacy.tab_requests') },
          { href: '/privacy/consent', label: t('privacy.tab_consent') },
          { href: '/privacy/log', label: t('privacy.tab_log') },
          { href: '/privacy/breach', label: t('privacy.tab_breach') },
        ]}
      />
      {children}
    </>
  );
}
