import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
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

/** Shows a plain message instead of the page when the role does not include it. */
export async function Allowed({ permission, children }: { permission: Permission; children: () => Promise<ReactNode> }) {
  const office = await getOffice();
  if (office.allows(permission)) return <>{await children()}</>;
  const t = await getTranslations('staff');
  return <Empty>{t('noAccess')}</Empty>;
}
