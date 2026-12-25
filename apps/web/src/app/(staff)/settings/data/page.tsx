import { Download } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ConfirmButton } from '@/components/actions';
import { Allowed } from '@/components/page-parts';
import { RestoreForm } from '@/components/restore-form';
import { getRuntime } from '@/server/runtime';
import { resetDemo } from '@/server/setup-actions';

export default async function DataPage() {
  const [{ env }, t] = await Promise.all([getRuntime(), getTranslations('settings')]);
  return (
    <Allowed permission="privacy.manage">
      {() =>
        Promise.resolve(
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <section className="card">
              <h2 className="text-xl font-semibold">{t('backupTitle')}</h2>
              <p className="mt-2 mb-4">{t('backupText')}</p>
              <a href="/settings/data/backup" download className="button-primary">
                <Download aria-hidden className="size-4" />
                {t('backupDownload')}
              </a>
            </section>
            <section className="card">
              <h2 className="text-xl font-semibold">{t('restoreTitle')}</h2>
              <p className="mt-2 mb-4">{t('restoreText')}</p>
              <RestoreForm />
            </section>
            {env.DEMO_MODE && (
              <section className="card">
                <h2 className="text-xl font-semibold">{t('resetTitle')}</h2>
                <p className="mt-2 mb-4">{t('resetText')}</p>
                <ConfirmButton label={t('resetButton')} question={t('resetSure')} confirm={t('resetConfirm')} run={resetDemo} />
              </section>
            )}
          </div>,
        )
      }
    </Allowed>
  );
}
