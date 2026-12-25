'use client';

import { ClipboardCheck, House, MessageCircle, Siren, Smartphone, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useTransition } from 'react';
import type { Role } from '@carecrew/core';
import { chooseDemoRole } from '@/server/staff-actions';

const ICONS = { home: House, inbox: MessageCircle, clinical: Stethoscope, approvals: ClipboardCheck, emergencies: Siren, simulator: Smartphone };
export type NavItem = keyof typeof ICONS;
const REFRESH_MS = 10_000;

export function Nav({ items, role, roles }: { items: { name: NavItem; count?: number }[]; role: Role; roles: readonly Role[] }) {
  const t = useTranslations();
  const path = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Staff must see a new emergency without reloading the page.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  return (
    <nav aria-label={t('nav.label')} className="border-border bg-surface border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 px-2 sm:px-4">
        <ul className="flex min-w-0 basis-full overflow-x-auto sm:flex-1 sm:basis-0">
          {items.map(({ name, count }) => {
            const Icon = ICONS[name];
            const isCurrent = path.startsWith(`/${name}`);
            return (
              <li key={name}>
                <Link href={`/${name}`} aria-current={isCurrent ? 'page' : undefined} className={`flex min-h-12 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap ${isCurrent ? 'border-primary font-semibold' : 'text-muted hover:text-text border-transparent'}`}>
                  <Icon aria-hidden className="size-4" />
                  {t(`nav.${name}`)}
                  {count !== undefined && count > 0 && <span className={`rounded-full px-2 text-xs font-semibold ${name === 'emergencies' ? 'bg-emergency text-on-emergency' : 'bg-primary text-on-primary'}`}>{count}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
        <label className="text-muted flex min-h-12 w-full items-center justify-between gap-2 px-2 text-sm sm:w-auto">
          {t('nav.viewAs')}
          <select className="border-border bg-surface text-text min-h-11 rounded-xl border px-2" value={role} disabled={isPending} onChange={(event) => startTransition(() => chooseDemoRole(event.target.value))}>
            {roles.map((item) => (
              <option key={item} value={item}>
                {t(`roles.${item}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </nav>
  );
}
