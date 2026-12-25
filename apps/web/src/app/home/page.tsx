import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { PageTitle } from '@/components/page-parts';
import { getOffice } from '@/server/staff';

export default async function HomePage() {
  const [office, t, nav] = await Promise.all([getOffice(), getTranslations('home'), getTranslations('nav')]);
  const [emergencies, frontDesk, clinical, approvals, metrics] = await Promise.all([
    office.emergencies(),
    office.allows('conversations.reply') ? office.frontDeskQueue() : undefined,
    office.allows('clinical.view') ? office.clinicalInbox() : undefined,
    office.allows('approvals.decide') ? office.approvals() : undefined,
    office.allows('metrics.view') ? office.metrics() : undefined,
  ]);
  const waiting = [
    { label: t('openEmergencies'), count: emergencies.filter((alert) => alert.status !== 'closed').length, href: '/emergencies' },
    { label: t('frontDesk'), count: frontDesk?.length, href: '/inbox?show=needs_staff' },
    { label: t('clinical'), count: clinical?.length, href: '/clinical' },
    { label: t('approvals'), count: approvals?.length, href: '/approvals' },
  ].filter((item) => item.count !== undefined);
  const reply = metrics?.medianFirstReply;
  const numbers = metrics && [
    { label: t('reply'), value: reply === undefined ? t('none') : reply < 1 ? t('instant') : reply < 60 ? t('seconds', { count: Math.round(reply) }) : t('minutes', { count: Math.round(reply / 60) }) },
    { label: t('automatic'), value: String(metrics.automaticReplies) },
    { label: t('bookings'), value: String(metrics.bookings) },
    { label: t('hours'), value: String(metrics.hoursSavedEstimate) },
    { label: t('noShow'), value: metrics.noShowPercent === undefined ? t('none') : `${metrics.noShowPercent}%` },
    { label: t('stopped'), value: String(metrics.stoppedBySupervisor) },
    { label: t('due'), value: formatRupees(metrics.duePaise) },
  ];
  return (
    <>
      <PageTitle title={nav('home')} intro={t('intro')} />
      <h2 className="mb-3 text-xl font-semibold">{t('needsYou')}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {waiting.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="card hover:border-primary block">
              <span className="font-serif text-4xl font-semibold">{item.count}</span>
              <span className="text-muted mt-1 block">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {numbers && (
        <>
          <h2 className="mt-8 mb-3 text-xl font-semibold">{t('numbers')}</h2>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {numbers.map((item) => (
              <div key={item.label} className="card flex flex-col-reverse justify-end">
                <dt className="text-muted mt-1 text-sm">{item.label}</dt>
                <dd className="text-2xl font-semibold">{item.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </>
  );
}
