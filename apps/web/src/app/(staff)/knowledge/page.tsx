import { getTranslations } from 'next-intl/server';
import { Allowed, PageTitle } from '@/components/page-parts';
import { KnowledgeSection } from '@/components/sections/knowledge';

export default async function KnowledgePage() {
  const t = await getTranslations();
  return (
    <>
      <PageTitle title={t('nav.knowledge')} intro={t('knowledge.intro')} />
      <Allowed permission="knowledge.manage">{() => Promise.resolve(<KnowledgeSection />)}</Allowed>
    </>
  );
}
