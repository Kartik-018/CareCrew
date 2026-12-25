import { Download } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { DAY_MS, istDateKey } from '@carecrew/core';
import { PrivacyDesk, type ErasureCheck, type RequestRow } from '@carecrew/office';
import { ActionForm, ConfirmButton, TextAction } from '@/components/actions';
import { formatter } from '@/components/format';
import { Allowed, Badge, Empty, Field } from '@/components/page-parts';
import { Time } from '@/components/time';
import { getRuntime } from '@/server/runtime';
import { closeRequest, eraseRecord, holdRecord } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export default async function PrivacyPage() {
  const [{ clock }, locale, t] = await Promise.all([getRuntime(), getLocale(), getTranslations()]);
  const date = (day: string) => formatter(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${day.slice(0, 10)}T06:00:00Z`));

  const eraseSteps = (request: RequestRow, check: ErasureCheck) => (
    <>
      <p className="text-muted text-sm">
        {t('privacy.lastActivity')} {date(check.lastActivity)}. {check.lastVisit ? `${t('privacy.lastVisit')} ${date(check.lastVisit)}.` : t('privacy.noVisit')}
      </p>
      {check.isInUse ? (
        <p className="border-warning mt-3 border-l-4 pl-3">{t('privacy.inUse')}</p>
      ) : (
        <>
          <p className="mt-3">{check.suggestedHold ? t('privacy.keepAdvice', { date: date(check.suggestedHold) }) : t('privacy.canErase')}</p>
          {check.suggestedHold && request.status === 'open' && (
            <div className="my-4">
              <ActionForm submit={t('privacy.keepSubmit')} run={holdRecord.bind(null, request.id)}>
                <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                  <Field label={t('privacy.keepUntil')}>
                    <input name="until" type="date" className="field" required min={istDateKey(new Date(clock.now().getTime() + DAY_MS))} defaultValue={check.suggestedHold} />
                  </Field>
                  <Field label={t('privacy.keepReason')}>
                    <input name="reason" className="field" required maxLength={500} defaultValue={t('privacy.keepReasonText')} />
                  </Field>
                </div>
              </ActionForm>
            </div>
          )}
          <div className="mt-3">
            <ConfirmButton label={t('privacy.erase')} question={t('privacy.eraseSure', { name: request.patient.name })} confirm={t('privacy.eraseConfirm')} run={eraseRecord.bind(null, request.id)} />
          </div>
        </>
      )}
    </>
  );

  const heading = (request: RequestRow) => (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-semibold">{t(`privacy.kind_${request.kind}`)}</h3>
        <Time at={request.at} />
      </div>
      <p>
        {request.patient.name} <span className="text-muted">{request.patient.phone}</span>
      </p>
      {request.note && <blockquote className="border-accent my-3 border-l-4 pl-3">{request.note}</blockquote>}
    </>
  );

  return (
    <Allowed permission="privacy.manage">
      {async () => {
        const desk = await getDesk(PrivacyDesk);
        const requests = await desk.requests();
        const open = await Promise.all(requests.filter((request) => request.status === 'open').map(async (request) => ({ request, check: request.kind === 'erase' ? await desk.checkErasure(request.id) : undefined })));
        const held = requests.filter((request) => request.status === 'on_hold');
        const closed = requests.filter((request) => request.status === 'done' || request.status === 'refused');
        return (
          <>
            <p className="text-muted mb-4">{t('privacy.requestsIntro')}</p>
            {open.length === 0 && <Empty>{t('privacy.noRequests')}</Empty>}
            <ul className="grid items-start gap-4 lg:grid-cols-2">
              {open.map(({ request, check }) => (
                <li key={request.id} className="card">
                  {heading(request)}
                  <div className="mt-3">
                    {check && eraseSteps(request, check)}
                    {request.kind === 'export' && (
                      <>
                        <a href={`/privacy/requests/${request.id}/file`} download className="button-primary">
                          <Download aria-hidden className="size-4" />
                          {t('privacy.download')}
                        </a>
                        <p className="text-muted mt-2 text-sm">{t('privacy.downloadHint')}</p>
                      </>
                    )}
                    {request.kind === 'correct' && <p className="text-sm">{t('privacy.correctHint')}</p>}
                    <Link href={`/patients/${request.patient.id}`} className="text-link inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                      {t('privacy.openPatient')}
                    </Link>
                    {request.kind !== 'erase' && <TextAction label={t('privacy.outcome')} submit={t('privacy.markDone')} run={closeRequest.bind(null, request.id, true)} />}
                    <details className="mt-1">
                      <summary className="text-muted min-h-11 cursor-pointer py-3 text-sm">{t('privacy.refuse')}</summary>
                      <TextAction label={t('privacy.whyRefuse')} submit={t('privacy.refuse')} primary={false} run={closeRequest.bind(null, request.id, false)} />
                    </details>
                  </div>
                </li>
              ))}
            </ul>
            {[
              { title: t('privacy.onHold'), rows: held },
              { title: t('privacy.closed'), rows: closed },
            ]
              .filter((group) => group.rows.length > 0)
              .map((group) => (
                <section key={group.title} className="mt-8">
                  <h2 className="mb-3 text-xl font-semibold">{group.title}</h2>
                  <ul className="grid items-start gap-4 lg:grid-cols-2">
                    {group.rows.map((request) => (
                      <li key={request.id} className="card">
                        {heading(request)}
                        <p className="mt-2">
                          <Badge tone={request.status === 'done' ? 'good' : 'wait'}>{request.status === 'on_hold' && request.keptUntil ? t('privacy.status_on_hold', { date: date(request.keptUntil) }) : t(request.status === 'done' ? 'privacy.status_done' : 'privacy.status_refused')}</Badge>
                        </p>
                        {request.outcome && <p className="text-muted mt-2 text-sm">{request.outcome}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </>
        );
      }}
    </Allowed>
  );
}
