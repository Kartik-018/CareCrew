import { getTranslations } from 'next-intl/server';

/** Shown for any link that does not work, without saying why, so nobody can test which links exist. */
export async function LinkEnded() {
  const t = await getTranslations('links');
  return (
    <div className="card py-10 text-center">
      <h1 className="text-2xl font-semibold">{t('endedTitle')}</h1>
      <p className="text-muted mt-2">{t('ended')}</p>
    </div>
  );
}
