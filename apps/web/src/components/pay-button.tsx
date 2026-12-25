'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { payBill } from '@/server/patient-actions';

export function PayButton({ token }: { token: string }) {
  const t = useTranslations('pay');
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  return (
    <>
      <button type="button" className="button-primary mt-6 min-w-40" disabled={isPending} onClick={() => startTransition(async () => setFailed(!(await payBill(token))))}>
        {t('pay')}
      </button>
      <p role="status" className="text-muted mt-4 text-sm">
        {failed ? t('failed') : t('demo')}
      </p>
    </>
  );
}
