import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { SetupDesk, StaffAssistant, type TaskName } from '@carecrew/office';
import { AgentIcon, CrewSteps } from '@/components/crew-steps';
import { PageTitle } from '@/components/page-parts';
import { formatter } from '@/components/format';
import { getDesk } from '@/server/staff';

const TASK_LINKS: Readonly<Record<TaskName, string>> = {
  emergencies: '/emergencies',
  clinical: '/clinical',
  front_desk: '/inbox?show=needs_staff',
  approvals: '/approvals',
  to_mark: '/calendar',
  unhappy: '/feedback',
  not_sent: '/care',
  reports_to_add: '/reports',
  overdue_bills: '/bills',
};

export default async function HomePage() {
  const [assistant, t, locale] = await Promise.all([getDesk(StaffAssistant), getTranslations(), getLocale()]);
  const [brief, steps, metrics] = await Promise.all([assistant.brief(), assistant.activity(), assistant.allows('metrics.view') ? assistant.metrics() : undefined]);
  const { visits, money } = brief;
  const setUp = assistant.allows('clinic.manage') ? Object.values(await (await getDesk(SetupDesk)).progress()) : [];
  const time = formatter(locale, { hour: 'numeric', minute: '2-digit' });
  const reply = metrics?.medianFirstReply;
  const numbers = metrics && [
    { label: t('home.reply'), value: reply === undefined ? t('home.none') : reply < 1 ? t('home.instant') : reply < 60 ? t('home.seconds', { count: Math.round(reply) }) : t('home.minutes', { count: Math.round(reply / 60) }) },
    { label: t('home.automatic'), value: metrics.automaticReplies },
    { label: t('home.hours'), value: metrics.hoursSavedEstimate },
    { label: t('home.bookings'), value: metrics.bookings },
    { label: t('home.noShow'), value: metrics.noShowPercent === undefined ? t('home.none') : `${metrics.noShowPercent}%` },
    { label: t('home.waitlist'), value: metrics.waitlistFilled },
    { label: t('home.reports'), value: metrics.reportsDelivered },
    { label: t('home.collected'), value: formatRupees(metrics.collectedPaise) },
    { label: t('home.due'), value: formatRupees(metrics.duePaise) },
    { label: t('home.reviews'), value: metrics.reviewRequests },
    { label: t('home.complaints'), value: metrics.complaintsCaught },
    { label: t('home.emergencies'), value: metrics.emergencies },
    { label: t('home.stopped'), value: metrics.stoppedBySupervisor },
  ];
  const facts = [
    visits && t('home.visits', { total: visits.total, left: visits.left }),
    visits?.nextAt && t('home.next', { time: time.format(new Date(visits.nextAt)) }),
    visits && visits.newPatients > 0 && t('home.newPatients', { count: visits.newPatients }),
    visits && visits.done > 0 && t('home.done', { count: visits.done }),
    visits && visits.missed.length > 0 && t('home.missed', { count: visits.missed.length, names: visits.missed.map((patient) => patient.name).join(', ') }),
    money && money.collectedPaise > 0 && t('home.collectedToday', { amount: formatRupees(money.collectedPaise) }),
    money && t('home.stillDue', { amount: formatRupees(money.duePaise), count: money.dueCount }),
  ].filter((fact) => typeof fact === 'string');

  return (
    <>
      <PageTitle title={t('nav.home')} />
      {setUp.includes(false) && (
        <section aria-labelledby="set-up" className="card mb-6 flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 id="set-up" className="text-lg font-semibold">
              {t('home.setUpTitle')}
            </h2>
            <p className="text-muted">{t('home.setUpText', { done: setUp.filter(Boolean).length, all: setUp.length })}</p>
          </div>
          <Link href="/onboarding" className="button-primary">
            {t('home.setUpOpen')}
          </Link>
        </section>
      )}
      {brief.isOn && (
        <section aria-labelledby="brief" className="card border-l-accent flex gap-4 border-l-4">
          <AgentIcon agent="staff_assistant" />
          <div>
            <h2 id="brief" className="text-xl font-semibold">
              {t(`home.${brief.part}`, { name: brief.name })}
            </h2>
            <ul className="text-muted mt-1 flex flex-wrap gap-x-5 gap-y-1">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <h2 className="mt-8 mb-3 text-xl font-semibold">{t('home.needsYou')}</h2>
      {brief.tasks.length === 0 ? (
        <p className="card flex items-center gap-3">
          <CircleCheck aria-hidden className="text-success size-5" />
          {t('staff.empty')}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {brief.tasks.map((task) => (
            <li key={task.name}>
              <Link href={TASK_LINKS[task.name]} className={`card block h-full ${task.name === 'emergencies' ? 'border-emergency' : 'hover:border-primary'}`}>
                <span className={`font-serif text-4xl font-semibold ${task.name === 'emergencies' ? 'text-emergency' : ''}`}>{task.count}</span>
                <span className="text-muted mt-1 block">{t(`home.task_${task.name}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className={`mt-8 grid items-start gap-6 ${numbers ? 'lg:grid-cols-2' : ''}`}>
        <section>
          <h2 className="mb-3 text-xl font-semibold">{t('home.activity')}</h2>
          <div className="card">
            {steps.length === 0 ? (
              <p className="text-muted">{t('home.noActivity')}</p>
            ) : (
              <CrewSteps steps={steps.map((step) => ({ ...step, time: time.format(new Date(step.at)), patient: step.patient && { name: step.patient.name, href: `/inbox/${step.conversationId}` } }))} />
            )}
          </div>
        </section>
        {numbers && (
          <section>
            <h2 className="mb-3 text-xl font-semibold">{t('home.numbers')}</h2>
            <dl className="grid grid-cols-2 gap-3">
              {numbers.map((item) => (
                <div key={item.label} className="card flex flex-col-reverse justify-end">
                  <dt className="text-muted mt-1 text-sm">{item.label}</dt>
                  <dd className="text-2xl font-semibold">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </>
  );
}
