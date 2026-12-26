import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export async function MissingPage() {
  const t = await getTranslations('problem');
  return (
    <div className="card mx-auto my-8 max-w-xl py-10 text-center">
      <h1 className="text-2xl font-semibold">{t('missingTitle')}</h1>
      <p className="text-muted mt-2 mb-6">{t('missingText')}</p>
      <Link href="/home" className="button-quiet">
        {t('home')}
      </Link>
    </div>
  );
}
