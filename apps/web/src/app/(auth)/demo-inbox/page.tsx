import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { LinkedText } from '@/components/linked-text';
import { Empty, PageTitle } from '@/components/page-parts';
import { getRuntime } from '@/server/runtime';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('inboxTitle') };
}

/** The emails that the demo would have sent to staff. */
export default async function DemoInboxPage() {
  const [{ env, demoEmail }, t] = await Promise.all([getRuntime(), getTranslations('auth')]);
  if (!env.DEMO_MODE) notFound();
  return (
    <>
      <PageTitle title={t('inboxTitle')} intro={t('inboxText')} />
      {demoEmail.sent.length === 0 && <Empty>{t('inboxEmpty')}</Empty>}
      <ul className="space-y-4">
        {demoEmail.sent.toReversed().map((email, index) => (
          <li key={demoEmail.sent.length - index} className="card">
            <p className="text-muted text-sm">{t('inboxTo', { address: email.to })}</p>
            <h2 className="mt-1 font-semibold">{email.subject}</h2>
            <p className="mt-3 whitespace-pre-line">
              <LinkedText text={email.text} />
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
