'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Opens as soon as it is shown. The browser keeps the keyboard inside and closes it with Escape. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = useTranslations('staff');
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId} onClose={onClose} className="border-border bg-surface text-text m-auto w-[min(32rem,calc(100vw-2rem))] overflow-visible rounded-2xl border p-5 backdrop:bg-black/50">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        <button type="button" className="button-quiet px-3" aria-label={t('close')} onClick={() => dialog.current?.close()}>
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
