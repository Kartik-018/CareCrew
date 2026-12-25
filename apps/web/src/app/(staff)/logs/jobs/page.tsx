import { CircleCheck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { LogDesk } from '@carecrew/office';
import { ActionButton } from '@/components/actions';
import { Allowed } from '@/components/page-parts';
import { Time } from '@/components/time';
import { dismissJob, retryJob } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export default async function JobsPage() {
  const t = await getTranslations();
  const nameOf = (type: string) => {
    const known = `logs.job_${type}` as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : type;
  };
  return (
    <Allowed permission="logs.view">
      {async () => {
        const { dead, next, waiting } = await (await getDesk(LogDesk)).jobs();
        return (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section>
              <h2 className="mb-3 text-xl font-semibold">{t('logs.dead')}</h2>
              {dead.length === 0 ? (
                <p className="card flex items-center gap-3">
                  <CircleCheck aria-hidden className="text-success size-5" />
                  {t('logs.noDead')}
                </p>
              ) : (
                <>
                  <p className="text-muted mb-3">{t('logs.deadHint')}</p>
                  <ul className="space-y-3">
                    {dead.map((job) => (
                      <li key={job.id} className="card">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="font-semibold">{nameOf(job.type)}</h3>
                          <Time at={job.runAt} />
                        </div>
                        <p className="text-muted mt-1 text-sm">
                          {t('logs.attempts', { count: job.attempts })}
                          {job.error && ` · ${job.error}`}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <ActionButton label={t('logs.retry')} run={retryJob.bind(null, job.id)} primary />
                          <ActionButton label={t('logs.dismiss')} run={dismissJob.bind(null, job.id)} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            <section>
              <h2 className="mb-3 text-xl font-semibold">{t('logs.next')}</h2>
              <div className="card">
                <p className="text-muted text-sm">{t('logs.waiting', { count: waiting })}</p>
                <ul className="divide-border mt-1 divide-y">
                  {next.map((job) => (
                    <li key={job.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
                      <span>{nameOf(job.type)}</span>
                      <Time at={job.runAt} />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        );
      }}
    </Allowed>
  );
}
