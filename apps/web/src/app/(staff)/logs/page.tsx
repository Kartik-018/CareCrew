import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatRupees } from '@carecrew/agents';
import { AGENT_IDS } from '@carecrew/core';
import { LogDesk } from '@carecrew/office';
import { AgentIcon } from '@/components/crew-steps';
import { Allowed, Empty, Field } from '@/components/page-parts';
import { Time } from '@/components/time';
import { staffText } from '@/i18n/staff-text';
import { getDesk } from '@/server/staff';

const FILTERS = ['all', 'stopped', 'failed'] as const;

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ show?: string; agent?: string; before?: string }> }) {
  const [query, t, locale] = await Promise.all([searchParams, getTranslations(), getLocale()]);
  const filter = FILTERS.find((item) => item === query.show) ?? 'all';
  const agent = AGENT_IDS.find((item) => item === query.agent);
  const say = (key: string, fallback: string) => {
    const known = key as Parameters<typeof t>[0];
    return t.has(known) ? t(known) : fallback;
  };
  const rupees = (paise: number) => formatRupees(Math.round(paise));
  return (
    <Allowed permission="logs.view">
      {async () => {
        const desk = await getDesk(LogDesk);
        const [{ rows, next }, costs] = await Promise.all([desk.runs({ filter, agent, before: query.before }), desk.costs()]);
        const params = new URLSearchParams({ show: filter, ...(agent && { agent }) });
        const spent = [
          { label: t('logs.costTotal'), value: rupees(costs.ai + costs.templates + costs.replies), note: t('logs.costHint') },
          { label: t('logs.costAi'), value: rupees(costs.ai), note: t('logs.aiReads', { count: costs.aiReads }) },
          { label: t('logs.costTemplates'), value: rupees(costs.templates), note: t('logs.messagesSent', { count: costs.templateMessages }) },
          { label: t('logs.costReplies'), value: rupees(costs.replies), note: t('logs.messagesSent', { count: costs.replyMessages }) },
        ];
        return (
          <>
            <h2 className="mb-3 text-xl font-semibold">{t('logs.cost')}</h2>
            <dl className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {spent.map((item) => (
                <div key={item.label} className="card">
                  <dt className="text-muted text-sm">{item.label}</dt>
                  <dd className="text-2xl font-semibold">{item.value}</dd>
                  <dd className="text-muted mt-1 text-xs">{item.note}</dd>
                </div>
              ))}
            </dl>
            <form className="mb-5 flex flex-wrap items-end gap-3">
              <Field label={t('logs.show')}>
                <select name="show" className="field" defaultValue={filter}>
                  {FILTERS.map((item) => (
                    <option key={item} value={item}>
                      {t(`logs.${item}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('logs.agent')}>
                <select name="agent" className="field" defaultValue={agent ?? ''}>
                  <option value="">{t('logs.allAgents')}</option>
                  {AGENT_IDS.map((item) => (
                    <option key={item} value={item}>
                      {t(`agents.${item}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" className="button-primary">
                {t('logs.show')}
              </button>
            </form>
            {rows.length === 0 ? (
              <Empty>{t('logs.none')}</Empty>
            ) : (
              <ul className="card divide-border divide-y p-0!">
                {rows.map((run) => (
                  <li key={run.id} className="flex gap-3 px-4 py-4 sm:px-5">
                    <AgentIcon agent={run.agent} />
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <p className="text-base font-medium">{t(`agents.${run.agent}`)}</p>
                        <Time at={run.at} />
                      </div>
                      <p>{say(`decisions.${run.decision}`, run.decision)}</p>
                      {run.reasons.length > 0 && (
                        <p className="border-warning my-2 border-l-4 pl-3">
                          <span className="font-medium">{t('logs.reasons')}:</span> {run.reasons.map((reason) => staffText(locale, reason)).join(' · ')}
                        </p>
                      )}
                      {run.tools.length > 0 && (
                        <ul className="text-muted mt-1">
                          {run.tools.map((tool, index) => (
                            <li key={index} className={tool.ok ? undefined : 'text-alarm'}>
                              {say(`actions.${tool.name}`, tool.name)}
                              {!tool.ok && ` (${t('logs.toolFailed')})`}
                            </li>
                          ))}
                        </ul>
                      )}
                      <dl className="text-muted mt-2 space-y-1 wrap-anywhere">
                        {run.input && (
                          <div>
                            <dt className="inline font-medium">{t('logs.input')}:</dt> <dd className="inline">{say(`actions.${run.input}`, run.input)}</dd>
                          </div>
                        )}
                        {run.output && (
                          <div>
                            <dt className="inline font-medium">{t('logs.output')}:</dt> <dd className="inline">{run.output}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex gap-3">
              {query.before && (
                <Link href={`/logs?${params}`} className="button-quiet">
                  {t('staff.newest')}
                </Link>
              )}
              {next && (
                <Link href={`/logs?${new URLSearchParams([...params, ['before', next]])}`} className="button-quiet">
                  {t('staff.older')}
                </Link>
              )}
            </div>
          </>
        );
      }}
    </Allowed>
  );
}
