'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ConfirmButton, type ActionResult } from './actions';
import { formatter } from './format';

export function RestoreForm() {
  const t = useTranslations('settings');
  const locale = useLocale();
  const router = useRouter();
  const [file, setFile] = useState<File>();
  const restore = async (): Promise<ActionResult> => {
    const response = await fetch('/settings/data/backup', { method: 'POST', body: file });
    const result = (await response.json().catch(() => ({ ok: false }))) as ActionResult & { madeAt?: string };
    if (!result.ok || result.madeAt === undefined) return result;
    router.refresh();
    return { ok: true, message: t('restored', { time: formatter(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(result.madeAt)) }) };
  };
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        {t('restoreFile')}
        <input type="file" accept=".enc" className="field py-2" onChange={(event) => setFile(event.target.files?.[0])} />
      </label>
      {file && <ConfirmButton key={`${file.name}${file.lastModified}`} label={t('restoreSubmit')} question={t('restoreSure')} confirm={t('restoreConfirm')} run={restore} />}
    </div>
  );
}
