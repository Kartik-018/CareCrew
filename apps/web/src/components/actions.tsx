'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, useTransition, type ReactNode } from 'react';
import type { Problem } from '@carecrew/office';

export interface ActionResult {
  ok: boolean;
  reason?: string;
  problem?: Problem;
  notSent?: boolean;
  message?: string;
  link?: string;
}

export function Outcome({ result }: { result: ActionResult | undefined }) {
  const t = useTranslations();
  const isClean = result?.ok === true && !result.notSent;
  const text = (): string => {
    if (!result) return '';
    if (result.notSent) return result.reason ? t('staff.savedNotSent', { reason: result.reason }) : t('staff.savedPaused');
    if (result.ok) return result.message ?? t('staff.saved');
    if (result.problem) return t(`problems.${result.problem}`);
    return result.reason ? t('staff.blocked', { reason: result.reason }) : t('staff.failed');
  };
  return (
    <div role="status" className={result ? (isClean ? 'text-success mt-2 text-sm' : 'border-warning mt-2 border-l-4 pl-3 text-sm') : ''}>
      {text()}
      {result?.link && <code className="border-border bg-background text-text mt-2 block rounded-xl border p-3 text-xs break-all select-all">{result.link}</code>}
    </div>
  );
}

/** A form whose fields are passed in. It empties itself after a successful save, unless `keep` is set. */
export function ActionForm({ submit, run, children, keep = false }: { submit: string; run: (form: FormData) => Promise<ActionResult>; children: ReactNode; keep?: boolean }) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(async () => {
          const next = await run(data);
          setResult(next);
          if (next.ok && !keep) setVersion((current) => current + 1);
        });
      }}
    >
      <div key={version} className="space-y-4">
        {children}
      </div>
      <div>
        <button type="submit" className="button-primary" disabled={isPending}>
          {submit}
        </button>
        <Outcome result={result} />
      </div>
    </form>
  );
}

/** One button that runs one change. `name` says which item it is for, when a list repeats the same button. */
export function ActionButton({ label, name, run, primary = false }: { label: string; name?: string; run: () => Promise<ActionResult>; primary?: boolean }) {
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();
  return (
    <div>
      <button type="button" aria-label={name} className={primary ? 'button-primary' : 'button-quiet'} disabled={isPending} onClick={() => startTransition(async () => setResult(await run()))}>
        {label}
      </button>
      {result && (!result.ok || result.notSent || result.message) && <Outcome result={result} />}
    </div>
  );
}

/** For changes that cannot be undone: the first press asks, the second one acts. */
export function ConfirmButton({ label, question, confirm, run, onResult }: { label: string; question: string; confirm: string; run: () => Promise<ActionResult>; onResult?: (result: ActionResult) => void }) {
  const t = useTranslations('staff');
  const [isAsking, setIsAsking] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [isPending, startTransition] = useTransition();
  if (!isAsking) {
    return (
      <div>
        <button type="button" className="button-quiet" onClick={() => setIsAsking(true)}>
          {label}
        </button>
        {result && !onResult && <Outcome result={result} />}
      </div>
    );
  }
  return (
    <div role="group" aria-label={question} className="border-warning w-full rounded-xl border p-3">
      <p className="mb-2 text-sm">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          className="button-primary"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const next = await run();
              setIsAsking(false);
              if (onResult) onResult(next);
              else setResult(next);
            })
          }
        >
          {confirm}
        </button>
        <button type="button" className="button-quiet" disabled={isPending} onClick={() => setIsAsking(false)}>
          {t('goBack')}
        </button>
      </div>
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
