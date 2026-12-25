'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { payDemoBill } from '@/server/patient-actions';

export function PayButton({ token }: { token: string }) {
  const t = useTranslations('pay');
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  return (
    <>
      <button type="button" className="button-primary mt-6 min-w-40" disabled={isPending} onClick={() => startTransition(async () => setFailed(!(await payDemoBill(token))))}>
        {t('pay')}
      </button>
      <p role="status" className="text-muted mt-4 text-sm">
        {failed ? t('failed') : t('demo')}
      </p>
    </>
  );
}
