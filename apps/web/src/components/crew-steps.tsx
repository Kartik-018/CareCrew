import { CalendarDays, ClipboardList, CreditCard, FileText, Headset, HeartPulse, ShieldCheck, Siren, Sparkles, Star, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { CrewStep } from '@carecrew/office';
import { staffText } from '@/i18n/staff-text';

/** Every agent keeps the same icon and colour on every screen. White on each colour passes WCAG AA. */
const AGENTS: Readonly<Record<string, { icon: LucideIcon; color: string }>> = {
  safety: { icon: Siren, color: '#0e7490' },
  front_desk: { icon: Headset, color: '#0e5a5f' },
  scheduler: { icon: CalendarDays, color: '#3f6212' },
  pre_visit: { icon: ClipboardList, color: '#7c5e10' },
  reports: { icon: FileText, color: '#1d4ed8' },
  follow_up: { icon: HeartPulse, color: '#6d28d9' },
  billing: { icon: CreditCard, color: '#92400e' },
  feedback: { icon: Star, color: '#9d174d' },
  supervisor: { icon: ShieldCheck, color: '#334155' },
  staff_assistant: { icon: Sparkles, color: '#475569' },
};

export function AgentIcon({ agent }: { agent: string }) {
  const { icon: Icon, color } = AGENTS[agent] ?? { icon: Sparkles, color: '#475569' };
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: color }}>
      <Icon aria-hidden className="size-4" />
    </span>
  );
}

export interface ShownStep extends CrewStep {
  /** Written by the page, because the browser and the server can format times differently. */
  time: string;
  patient?: { name: string; href: string };
}

/** What the agents did, in plain words. */
export function CrewSteps({ steps }: { steps: readonly ShownStep[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const say = (key: string, fallback: string) => {
    const known = key as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : fallback;
  };
  return (
    <ol className="space-y-4">
      {steps.map((step) => (
        <li key={step.id} className="arrive flex gap-3">
          <AgentIcon agent={step.agent} />
          <div className="min-w-0">
            <p className="font-medium">
              {say(`agents.${step.agent}`, step.agent)} <span className="text-muted ml-1 text-xs font-normal">{step.time}</span>
            </p>
            {step.actions.map((action) => (
              <p key={action} className="text-sm">
                {say(`actions.${action}`, action)}
              </p>
            ))}
            <p className={step.actions.length > 0 ? 'text-muted text-sm' : 'text-sm'}>{say(`decisions.${step.decision}`, step.decision)}</p>
            {step.reasons.map((reason) => (
              <p key={reason} className="text-muted text-sm">
                {staffText(locale, reason)}
              </p>
            ))}
            {step.patient && (
              <Link href={step.patient.href} className="text-link text-sm underline-offset-2 hover:underline">
                {step.patient.name}
              </Link>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
