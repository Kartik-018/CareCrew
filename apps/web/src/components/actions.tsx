'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import type { ActionResult } from '@/server/staff-actions';

function Outcome({ result }: { result: ActionResult | undefined }) {
  const t = useTranslations('staff');
  return (
    <p role="status" className={result && !result.ok ? 'border-warning mt-2 border-l-4 pl-3 text-sm' : 'text-success mt-2 text-sm'}>
      {result && (result.ok ? t('saved') : result.reason ? t('blocked', { reason: result.reason }) : t('failed'))}
    </p>
  );
}

/** One button that runs one change. */
export function ActionButton({ label, run, primary = false }: { label: string; run: () => Promise<ActionResult>; primary?: boolean }) {
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();
  return (
    <div>
      <button type="button" className={primary ? 'button-primary' : 'button-quiet'} disabled={isPending} onClick={() => startTransition(async () => setResult(await run()))}>
        {label}
      </button>
      {result && !result.ok && <Outcome result={result} />}
    </div>
  );
}

/** A text box with one action. The text stays in place if the action fails. */
export function TextAction({ label, submit, run, initial = '', primary = true }: { label: string; submit: string; run: (text: string) => Promise<ActionResult>; initial?: string; primary?: boolean }) {
  const id = useId();
  const [text, setText] = useState(initial);
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const next = await run(text);
          setResult(next);
          if (next.ok) setText(initial);
        });
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <textarea id={id} className="border-border bg-background mt-1 block min-h-20 w-full rounded-xl border p-3" value={text} maxLength={4000} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className={`mt-2 ${primary ? 'button-primary' : 'button-quiet'}`} disabled={isPending || !text.trim()}>
        {submit}
      </button>
      <Outcome result={result} />
    </form>
  );
}
