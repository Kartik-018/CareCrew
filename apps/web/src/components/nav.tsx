'use client';

import { BookOpen, Bot, CalendarDays, ClipboardCheck, FileText, HeartPulse, House, IndianRupee, LockKeyhole, LogOut, MessageCircle, MessageSquareText, ScrollText, Settings, Siren, Smartphone, Star, Stethoscope, UserRound, Users } from 'lucide-react';
import Link, { useLinkStatus } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useTransition } from 'react';
import type { Role } from '@carecrew/core';
import { signOut, switchDemoRole } from '@/server/auth-actions';

const ICONS = {
  home: House,
  inbox: MessageCircle,
  clinical: Stethoscope,
  approvals: ClipboardCheck,
  emergencies: Siren,
  calendar: CalendarDays,
  patients: Users,
  reports: FileText,
  care: HeartPulse,
  bills: IndianRupee,
  feedback: Star,
  agents: Bot,
  knowledge: BookOpen,
  templates: MessageSquareText,
  privacy: LockKeyhole,
  logs: ScrollText,
  settings: Settings,
  simulator: Smartphone,
};
export interface NavLink {
  name: keyof typeof ICONS;
  count?: number;
  startsGroup?: boolean;
}
const REFRESH_MS = 10_000;

/** Pulses while its page loads, so a tap on a slow connection gets an answer at once. */
function NavIcon({ name, isCurrent }: { name: NavLink['name']; isCurrent: boolean }) {
  const Icon = ICONS[name];
  const { pending } = useLinkStatus();
  return <Icon aria-hidden className={`size-4 shrink-0 ${isCurrent || pending ? 'text-primary' : ''} ${pending ? 'animate-pulse' : ''}`} />;
}

/** A sidebar on large screens, and a bar that scrolls sideways on phones. */
export function Nav({ items, name, role, demoRoles, isBelowBanner }: { items: NavLink[]; name: string; role: Role; demoRoles: readonly Role[]; isBelowBanner: boolean }) {
  const t = useTranslations();
  const path = usePathname();
  const router = useRouter();
  const list = useRef<HTMLUListElement>(null);
  const [isPending, startTransition] = useTransition();

  // Staff must see a new emergency without reloading the page.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  // On a phone, the current page can be outside the visible part of the bar.
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);

  return (
    <nav
      aria-label={t('nav.label')}
      className={`border-border bg-surface flex flex-wrap items-center border-b px-2 lg:sticky lg:w-60 lg:shrink-0 lg:flex-col lg:flex-nowrap lg:items-stretch lg:self-start lg:overflow-y-auto lg:border-r lg:border-b-0 lg:p-3 ${isBelowBanner ? 'lg:top-12 lg:h-[calc(100dvh-3rem)]' : 'lg:top-0 lg:h-dvh'}`}
    >
      <ul ref={list} className="flex min-w-0 basis-full overflow-x-auto sm:flex-1 sm:basis-0 lg:flex-none lg:flex-col lg:gap-0.5">
        {items.map(({ name, count, startsGroup }) => {
          const isCurrent = path === `/${name}` || path.startsWith(`/${name}/`);
          return (
            <li key={name} className={startsGroup ? 'lg:border-border lg:mt-3 lg:border-t lg:pt-3' : undefined}>
              <Link
                href={`/${name}`}
                aria-current={isCurrent ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-2.5 border-b-2 px-3 text-sm whitespace-nowrap lg:min-h-11 lg:rounded-xl lg:border-b-0 ${isCurrent ? 'border-primary lg:bg-background font-semibold' : 'text-muted hover:text-text border-transparent'}`}
              >
                <NavIcon name={name} isCurrent={isCurrent} />
                {t(`nav.${name}`)}
                {count !== undefined && count > 0 && <span className={`rounded-full px-2 text-xs font-semibold lg:ml-auto ${name === 'emergencies' ? 'bg-emergency text-on-emergency' : 'bg-primary text-on-primary'}`}>{count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="lg:border-border flex min-h-12 w-full items-center gap-2 px-2 text-sm sm:w-auto lg:order-first lg:mb-3 lg:flex-wrap lg:gap-y-1 lg:border-b lg:pb-3">
        {demoRoles.length > 0 ? (
          <label className="text-muted flex min-w-0 flex-1 items-center gap-2 lg:block lg:basis-full">
            <span className="hidden sm:inline">{t('nav.viewAs')}</span>
            <select aria-label={t('nav.viewAs')} className="border-border bg-surface text-text min-h-11 w-full min-w-0 rounded-xl border px-2 sm:w-auto lg:mt-1 lg:w-full" value={role} disabled={isPending} onChange={(event) => startTransition(() => switchDemoRole(event.target.value))}>
              {demoRoles.map((item) => (
                <option key={item} value={item}>
                  {t(`roles.${item}`)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="min-w-0 flex-1 truncate lg:basis-full">
            <span className="font-medium">{name}</span> <span className="text-muted lg:block">{t(`roles.${role}`)}</span>
          </p>
        )}
        <Link href="/account" className="text-muted hover:text-text inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl lg:min-h-9 lg:basis-full lg:justify-start lg:px-1">
          <UserRound aria-hidden className="size-4" />
          <span className="sr-only lg:not-sr-only">{t('auth.account')}</span>
        </Link>
        <form action={signOut} className="lg:basis-full">
          <button type="submit" className="text-muted hover:text-text inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-xl lg:min-h-9 lg:px-1">
            <LogOut aria-hidden className="size-4" />
            <span className="sr-only lg:not-sr-only">{t('auth.signOut')}</span>
          </button>
        </form>
      </div>
    </nav>
  );
}
