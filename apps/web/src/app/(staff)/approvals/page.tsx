import { getLocale, getTranslations } from 'next-intl/server';
import { TextAction } from '@/components/actions';
import { Allowed, Empty, PageTitle } from '@/components/page-parts';
import { RoutineApprovals } from '@/components/routine-approvals';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { getOffice } from '@/server/staff';
import { approveAction, rejectAction } from '@/server/staff-actions';

export default async function ApprovalsPage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <>
      <PageTitle title={t('nav.approvals')} intro={t('approvals.intro')} />
      <Allowed permission="approvals.decide">
        {async () => {
          const drafts = await (await getOffice()).approvals();
          const routine = drafts.filter((draft) => draft.isRoutine && draft.canDecide).length;
          return (
            <>
              <RoutineApprovals count={routine} />
              {drafts.length === 0 && <Empty>{t('staff.empty')}</Empty>}
              <ul className="grid gap-4 lg:grid-cols-2">
                {drafts.map((draft) => (
                  <li key={draft.id} className="card">
                    <div className="flex flex-wrap justify-between gap-2">
                      <p className="font-medium">{draft.patient.name}</p>
                      <Time at={draft.at} />
                    </div>
                    <p className="text-muted text-sm">{t('approvals.from', { agent: t(`agents.${draft.agent}` as Parameters<typeof t>[0]) })}</p>
                    <p className="border-warning my-3 border-l-4 pl-3 text-sm">{staffText(locale, draft.blockedReason ?? '')}</p>
                    {draft.canDecide ? (
                      <>
                        <TextAction label={t('approvals.edit')} submit={t('approvals.approve')} initial={draft.text} run={approveAction.bind(null, draft.id)} />
                        <details className="mt-2">
                          <summary className="text-muted min-h-11 cursor-pointer py-3 text-sm">{t('approvals.reject')}</summary>
                          <TextAction label={t('approvals.note')} submit={t('approvals.reject')} primary={false} run={rejectAction.bind(null, draft.id)} />
                        </details>
                      </>
                    ) : (
                      <>
                        <p>{draft.text}</p>
                        <p className="text-muted mt-3 text-sm">{t('approvals.managerOnly')}</p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Allowed>
    </>
  );
}
