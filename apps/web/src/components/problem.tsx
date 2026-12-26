'use client';

import { useTranslations } from 'next-intl';

/** Shown in place of a page that failed. The server has already logged why. */
export function Problem({ retry }: { retry: () => void }) {
  const t = useTranslations('problem');
  return (
    <div role="alert" className="card mx-auto my-8 max-w-xl py-10 text-center">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted mt-2 mb-6">{t('text')}</p>
      <button type="button" className="button-primary" onClick={retry}>
        {t('retry')}
      </button>
    </div>
  );
}
