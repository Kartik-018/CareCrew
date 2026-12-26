import { Star } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { CLINICAL_COMMENT } from '@carecrew/agents';
import { FeedbackDesk, LATEST } from '@carecrew/office';
import { TextAction } from '@/components/actions';
import { CallLink } from '@/components/call-link';
import { Allowed, Badge, Empty, LatestOnly, PageTitle } from '@/components/page-parts';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { resolveFeedback } from '@/server/desk-actions';
import { getDesk } from '@/server/staff';

const STARS = [1, 2, 3, 4, 5];

export default async function FeedbackPage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <>
      <PageTitle title={t('nav.feedback')} intro={t('feedback.intro')} />
      <Allowed permission="feedback.view">
        {async () => {
          const opinions = await (await getDesk(FeedbackDesk)).list();
          if (opinions.length === 0) return <Empty>{t('feedback.none')}</Empty>;
          // Older complaints that are still open come after these, and would make the average look worse than it is.
          const latest = opinions.slice(0, LATEST);
          const average = latest.reduce((sum, opinion) => sum + opinion.rating, 0) / latest.length;
          const open = opinions.filter((opinion) => opinion.state === 'open');
          const groups = [
            { title: t('feedback.open'), items: open },
            { title: t('feedback.all'), items: opinions.filter((opinion) => opinion.state !== 'open') },
          ].filter((group) => group.items.length > 0);
          return (
            <>
              <dl className="mb-6 grid gap-3 sm:grid-cols-3">
                {[
                  { label: t('feedback.average', { count: latest.length }), value: t('feedback.outOf', { rating: average.toFixed(1) }) },
                  { label: t('feedback.open'), value: open.length },
                  { label: t('feedback.reviews'), value: opinions.filter((opinion) => opinion.state === 'review_requested').length },
                ].map((item) => (
                  <div key={item.label} className="card flex flex-col-reverse justify-end">
                    <dt className="text-muted mt-1 text-sm">{item.label}</dt>
                    <dd className="text-2xl font-semibold">{item.value}</dd>
                  </div>
                ))}
              </dl>
              {groups.map((group) => (
                <section key={group.title} className="mb-7">
                  <h2 className="mb-3 text-xl font-semibold">{group.title}</h2>
                  <ul className="grid gap-3 lg:grid-cols-2">
                    {group.items.map((opinion) => (
                      <li key={opinion.id} className="card">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium">{opinion.patient.name}</p>
                            <p className="text-muted text-sm">
                              {opinion.doctorName} · <Time at={opinion.at} />
                            </p>
                          </div>
                          <Badge tone={opinion.state === 'open' ? 'wait' : opinion.state === 'noted' ? 'plain' : 'good'}>{t(`feedback.state_${opinion.state}`)}</Badge>
                        </div>
                        <p role="img" aria-label={t('feedback.outOf', { rating: opinion.rating })} className="text-accent mt-2 flex gap-0.5">
                          {STARS.map((star) => (
                            <Star key={star} aria-hidden className={`size-5 ${star <= opinion.rating ? 'fill-current' : 'opacity-40'}`} />
                          ))}
                        </p>
                        {opinion.comment && <p className="mt-2 wrap-anywhere">{opinion.comment === CLINICAL_COMMENT ? staffText(locale, opinion.comment) : opinion.comment}</p>}
                        {opinion.resolutionNote && (
                          <p className="border-success mt-2 border-l-4 pl-3 text-sm">
                            {t('feedback.whatWeDid')}: {opinion.resolutionNote}
                          </p>
                        )}
                        {opinion.state === 'open' && (
                          <>
                            <CallLink phone={opinion.patient.phone} className="button-quiet my-3" />
                            <TextAction label={t('feedback.note')} submit={t('feedback.resolve')} run={resolveFeedback.bind(null, opinion.id)} />
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <LatestOnly shown={opinions.length} />
            </>
          );
        }}
      </Allowed>
    </>
  );
}
