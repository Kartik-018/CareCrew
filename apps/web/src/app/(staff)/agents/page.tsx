import { getLocale, getTranslations } from 'next-intl/server';
import { Allowed, PageTitle } from '@/components/page-parts';
import { AgentsSection } from '@/components/sections/agents';

export default async function AgentsPage() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations()]);
  return (
    <>
      <PageTitle title={t('nav.agents')} intro={t('agentPage.intro')} />
      <Allowed permission="agents.manage">{() => Promise.resolve(<AgentsSection locale={locale} />)}</Allowed>
    </>
  );
}
