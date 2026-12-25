import { FileText } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { LinkEnded } from '@/components/link-ended';
import { Time } from '@/components/time';
import { getRuntime } from '@/server/runtime';

export default async function ReportLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { links }, t] = await Promise.all([params, getRuntime(), getTranslations('links')]);
  const report = await links.report(token);
  if (!report) return <LinkEnded />;
  return (
    <div className="card py-10 text-center">
      <FileText aria-hidden className="text-primary mx-auto size-10" />
      <h1 className="mt-4 text-2xl font-semibold">{t('reportTitle')}</h1>
      <p className="text-muted mt-1">{report.clinic}</p>
      <a href={`/r/${token}/file`} target="_blank" rel="noreferrer" className="button-primary mt-6">
        {t('openReport')}
      </a>
      <p className="text-muted mt-6 text-sm">
        {t('until')} <Time at={report.expiresAt} />
      </p>
      <p className="text-muted mt-1 text-sm">{t('reportQuestions')}</p>
    </div>
  );
}
