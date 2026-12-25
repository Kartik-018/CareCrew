'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { approveRoutineAction } from '@/server/staff-actions';
import { ConfirmButton, Outcome, type ActionResult } from './actions';

/** Approves every draft the Supervisor had no objection to. The result stays on the page after the drafts are gone. */
export function RoutineApprovals({ count }: { count: number }) {
  const t = useTranslations('approvals');
  const [result, setResult] = useState<ActionResult>();
  return (
    <div className={count > 0 || result ? 'mb-4' : undefined}>
      {count > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-72">{t('routine', { count })}</p>
          <ConfirmButton label={t('routineSend')} question={t('routineSure', { count })} confirm={t('routineConfirm')} run={approveRoutineAction} onResult={setResult} />
        </div>
      )}
      <Outcome result={result} />
    </div>
  );
}
