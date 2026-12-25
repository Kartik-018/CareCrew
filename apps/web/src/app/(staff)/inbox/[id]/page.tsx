import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton, TextAction } from '@/components/actions';
import { Allowed } from '@/components/page-parts';
import { Time } from '@/components/time';
import { getOffice } from '@/server/staff';
import { pauseAction, replyAction } from '@/server/staff-actions';

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t] = await Promise.all([params, getTranslations()]);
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
                  {thread.patient.phone} · {t(`status.${thread.status}`)}
                </p>
              </div>
              {thread.canReply && thread.status !== 'emergency' && <ActionButton key={String(thread.paused)} label={t(thread.paused ? 'staff.resume' : 'staff.pause')} run={pauseAction.bind(null, thread.id, !thread.paused)} />}
            </div>
            {thread.paused && <p className="border-warning bg-surface mb-4 rounded-xl border-l-4 px-4 py-3">{t('staff.paused')}</p>}
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="space-y-4">
                <ol className="card space-y-3">
                  {thread.messages.map((message) => (
                    <li key={message.id} className={`flex ${message.from === 'patient' ? 'justify-start' : 'justify-end'}`}>
                      <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${message.from === 'patient' ? 'border-border border' : 'bg-bubble'}`}>
                        <p className="text-xs font-semibold">{message.from === 'patient' ? t('staff.patient') : message.from === 'staff' ? t('staff.staffMember') : t(`agents.${message.agent}` as Parameters<typeof t>[0])}</p>
                        <p className={`break-words whitespace-pre-wrap ${message.text === undefined ? 'text-muted italic' : ''}`}>{message.text ?? t('staff.hidden')}</p>
                        <Time at={message.at} />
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
                <ol className="mt-3 space-y-3 text-sm">
                  {thread.runs.map((run) => {
                    const decision = `decisions.${run.decision}` as Parameters<typeof t>[0];
                    return (
                      <li key={run.id}>
                        <p className="font-medium">{t(`agents.${run.agent}` as Parameters<typeof t>[0])}</p>
                        <p>{t.has(decision) ? t(decision) : run.decision}</p>
                        <Time at={run.at} />
                      </li>
                    );
                  })}
                </ol>
              </section>
            </div>
          </>
        );
      }}
    </Allowed>
  );
}
