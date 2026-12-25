import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { AgentId, Language } from '@carecrew/core';
import { SetupDesk, type AgentCard } from '@carecrew/office';
import { ActionButton } from '@/components/actions';
import { AgentIcon } from '@/components/crew-steps';
import { clockText } from '@/components/format';
import { Badge } from '@/components/page-parts';
import { switchAgent } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

export const LANGUAGES: Readonly<Record<Language, string>> = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish' };
/** Works only for staff, so it has no settings about messages to patients. */
export const isForStaff = (agent: AgentId) => agent === 'staff_assistant';

export async function agentFacts(card: AgentCard, locale: string): Promise<string[]> {
  if (card.isAlwaysOn || isForStaff(card.agent)) return [];
  const t = await getTranslations('agentPage');
  return [
    t(card.autonomy),
    card.hours ? t('between', { start: clockText(locale, card.hours.start), end: clockText(locale, card.hours.end) }) : t('allDay'),
    t(card.tone),
    card.languages ? card.languages.map((language) => LANGUAGES[language]).join(', ') : t('allLanguages'),
  ];
}

export async function AgentsSection({ locale }: { locale: string }) {
  const [desk, t] = await Promise.all([getDesk(SetupDesk), getTranslations()]);
  const cards = await Promise.all((await desk.agents()).map(async (card) => ({ ...card, facts: await agentFacts(card, locale) })));
  return (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => (
        <li key={card.agent} className="card flex flex-col">
          <div className="flex items-center gap-3">
            <AgentIcon agent={card.agent} />
            <h2 className="flex-1 text-lg font-semibold">{t(`agents.${card.agent}`)}</h2>
            <Badge tone={card.enabled ? 'good' : 'wait'}>{t(card.isAlwaysOn ? 'agentPage.alwaysOn' : card.enabled ? 'agentPage.on' : 'agentPage.off')}</Badge>
          </div>
          <p className="mt-3">{t(`agentPage.about_${card.agent}`)}</p>
          {card.facts.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {card.facts.map((fact) => (
                <li key={fact} className="badge">
                  {fact}
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted mt-3 mb-4 text-sm">
            {!isForStaff(card.agent) && [t('agentPage.week', { count: card.runs }), card.stopped > 0 && t('agentPage.stopped', { count: card.stopped }), card.failed > 0 && t('agentPage.failed', { count: card.failed })].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Link href={`/agents/${card.agent}`} className="button-quiet" aria-label={`${t(`agents.${card.agent}`)}: ${t('agentPage.open')}`}>
              {t('agentPage.open')}
            </Link>
            {!card.isAlwaysOn && <ActionButton label={t(card.enabled ? 'agentPage.turnOff' : 'agentPage.turnOn')} name={`${t(`agents.${card.agent}`)}: ${t(card.enabled ? 'agentPage.turnOff' : 'agentPage.turnOn')}`} run={switchAgent.bind(null, card.agent, !card.enabled)} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
