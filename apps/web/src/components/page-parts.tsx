import { ChevronDown } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { LATEST } from '@carecrew/office';
import type { Permission } from '@carecrew/security';
import { getOffice } from '@/server/staff';

export function PageTitle({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {intro && <p className="text-muted mt-1">{intro}</p>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="card text-muted py-10 text-center">{children}</p>;
}

/** Below a list that holds only the latest finished records, so nobody thinks that an older one is lost. */
export async function LatestOnly({ shown }: { shown: number }) {
  const t = await getTranslations('staff');
  return shown < LATEST ? null : <p className="text-muted mt-3 text-sm">{t('latestOnly', { count: LATEST })}</p>;
}

/** Shows a plain message instead of the page when the role does not include it. */
export async function Allowed({ permission, children }: { permission: Permission; children: () => Promise<ReactNode> }) {
  const office = await getOffice();
  if (office.allows(permission)) return <>{await children()}</>;
  const t = await getTranslations('staff');
  return <Empty>{t('noAccess')}</Empty>;
}

/** A form or list that opens when it is needed. */
export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="card group mb-5 p-0! open:pb-1">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium sm:px-5">
        {title}
        <ChevronDown aria-hidden className="text-muted size-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-border border-t p-4 sm:p-5">{children}</div>
    </details>
  );
}

const TONES = { good: 'border-success', wait: 'border-warning', plain: '' };
export function Badge({ tone = 'plain', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`badge ${TONES[tone]}`}>{children}</span>;
}

/** A labelled box around one input. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      {children}
      {hint && <span className="text-muted mt-1 block text-xs font-normal">{hint}</span>}
    </label>
  );
}

/** A yes-or-no choice in a form. */
export function Tick({ name, label, hint, isOn }: { name: string; label: string; hint?: string; isOn: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={isOn} className="accent-primary size-5 shrink-0" />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="text-muted block text-xs">{hint}</span>}
      </span>
    </label>
  );
}
