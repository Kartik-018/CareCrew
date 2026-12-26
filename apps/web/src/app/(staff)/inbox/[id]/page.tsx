import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ActionButton, TextAction } from '@/components/actions';
import { CallLink } from '@/components/call-link';
import { CrewSteps } from '@/components/crew-steps';
import { Allowed } from '@/components/page-parts';
import { formatter } from '@/components/format';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { getOffice } from '@/server/staff';
import { finishTaskAction, pauseAction, replyAction } from '@/server/staff-actions';

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t, locale] = await Promise.all([params, getTranslations(), getLocale()]);
  const time = formatter(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <Allowed permission="patients.view">
      {async () => {
        const thread = await (await getOffice()).thread(id).catch(() => notFound());
        return (
          <>
            <Link href="/inbox" className="text-muted hover:text-text inline-flex min-h-11 items-center gap-2 text-sm">
              <ArrowLeft aria-hidden className="size-4" />
              {t('staff.back')}
            </Link>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold">{thread.patient.name}</h1>
                <p className="text-muted">
                  {thread.patient.phone ?? t('staff.noPhone')} · {t(`status.${thread.status}`)}
                </p>
              </div>
              {thread.canReply && thread.status !== 'emergency' && <ActionButton key={String(thread.paused)} label={t(thread.paused ? 'staff.resume' : 'staff.pause')} run={pauseAction.bind(null, thread.id, !thread.paused)} />}
            </div>
            {thread.paused && <p className="border-warning bg-surface mb-4 rounded-xl border-l-4 px-4 py-3">{t('staff.paused')}</p>}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="space-y-4">
                {thread.tasks.length > 0 && (
                  <section className="card border-l-warning border-l-4">
                    <h2 className="text-lg font-semibold">{t('staff.tasks')}</h2>
                    <ul className="mt-2 space-y-4">
                      {thread.tasks.map((task) => (
                        <li key={task.id}>
                          <p>{task.reason === undefined ? t('staff.taskUnclear') : staffText(locale, task.reason)}</p>
                          <Time at={task.at} />
                          <div className="mt-2 flex flex-wrap gap-2">
                            <CallLink phone={thread.patient.phone} className="button-quiet" />
                            <ActionButton label={t('staff.taskDone')} run={finishTaskAction.bind(null, task.id)} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <ol className="card space-y-3">
                  {thread.messages.map((message) => (
                    <li key={message.id} className={`flex ${message.from === 'patient' ? 'justify-start' : 'justify-end'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${message.from === 'patient' ? 'border-border border' : 'bg-bubble'}`}>
                        <p className="text-xs font-semibold">{message.from === 'patient' ? t('staff.patient') : message.from === 'staff' ? t('staff.staffMember') : t(`agents.${message.agent}` as Parameters<typeof t>[0])}</p>
                        {message.media && <p className="text-muted italic">{t(`staff.file_${message.media}`)}</p>}
                        {message.text !== '' && <p className={`wrap-anywhere whitespace-pre-wrap ${message.text === undefined ? 'text-muted italic' : ''}`}>{message.text ?? t('staff.hidden')}</p>}
                        <Time at={message.at} />
                        {(message.status === 'delivered' || message.status === 'read') && <span className="text-muted text-xs"> · {t(`staff.message_${message.status}`)}</span>}
                        {message.status === 'failed' && <p className="text-xs font-semibold">{t('staff.message_failed')}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
                {thread.canReply && (
                  <div className="card">
                    <TextAction label={t('staff.reply')} submit={t('staff.send')} run={replyAction.bind(null, thread.id)} />
                  </div>
                )}
              </div>
              <section className="card">
                <h2 className="text-lg font-semibold">{t('staff.steps')}</h2>
                <div className="mt-3">
                  <CrewSteps steps={thread.runs.toReversed().map((run) => ({ ...run, time: time.format(new Date(run.at)) }))} />
                </div>
              </section>
            </div>
          </>
        );
      }}
    </Allowed>
  );
}
