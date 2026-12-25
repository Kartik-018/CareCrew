import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Fragment } from 'react';
import { SetupDesk, type TemplateRow } from '@carecrew/office';
import { ActionButton, TextAction } from '@/components/actions';
import { Allowed, Badge, PageTitle } from '@/components/page-parts';
import { LANGUAGES } from '@/components/sections/agents';
import { getRuntime } from '@/server/runtime';
import { decideTemplate, dropProposal, proposeTemplate, syncTemplates } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

const TONES = { approved: 'good', pending: 'wait', rejected: 'wait', draft: 'plain' } as const;

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<{ language?: string }> }) {
  const [query, { env }, t] = await Promise.all([searchParams, getRuntime(), getTranslations()]);
  const language = (['hi', 'hinglish'] as const).find((item) => item === query.language) ?? 'en';
  /** The wording with the name of each value in place of its number. */
  const shown = (row: TemplateRow, body: string) =>
    body.split(/\{\{(\d+)\}\}/).map((part, index) => {
      const value = index % 2 === 1 ? row.values[Number(part) - 1] : undefined;
      return <Fragment key={index}>{value ? <span className="bg-bubble rounded px-1.5 text-sm font-medium">{t(`templates.value_${value}`)}</span> : part}</Fragment>;
    });
  return (
    <>
      <PageTitle title={t('nav.templates')} intro={t('templates.intro')} />
      <Allowed permission="knowledge.manage">
        {async () => {
          const all = await (await getDesk(SetupDesk)).templates();
          const rows = all.filter((row) => row.language === language);
          return (
            <>
              {env.CHANNEL_PROVIDER === 'whatsapp' && (
                <section className="card mb-5">
                  <h2 className="text-lg font-semibold">{t('templates.syncTitle', { approved: all.filter((row) => row.approval === 'approved').length, total: all.length })}</h2>
                  <p className="text-muted mt-1 mb-3 text-sm">{t('templates.syncText')}</p>
                  <ActionButton label={t('templates.sync')} run={syncTemplates} />
                </section>
              )}
              <nav aria-label={t('templates.language')} className="mb-5 flex flex-wrap gap-2">
                {(['en', 'hi', 'hinglish'] as const).map((item) => (
                  <Link key={item} href={`/templates?language=${item}`} aria-current={item === language ? 'page' : undefined} className={item === language ? 'button-primary' : 'button-quiet'}>
                    {LANGUAGES[item]}
                  </Link>
                ))}
              </nav>
              <ul className="grid items-start gap-4 lg:grid-cols-2">
                {rows.map((row) => (
                  <li key={row.id} id={row.name} className="card scroll-mt-16">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="mr-auto text-lg font-semibold">{t(`templates.title_${row.name}`)}</h2>
                      <Badge>{t(`templates.${row.category}`)}</Badge>
                      <Badge tone={TONES[row.approval]}>{t(`templates.${row.approval}`)}</Badge>
                    </div>
                    <p className="text-muted text-sm">{t('templates.sentBy', { agent: t(`agents.${row.agent}`) })}</p>
                    <p lang={language === 'hi' ? 'hi' : 'en'} className="mt-3 leading-relaxed whitespace-pre-line">
                      {shown(row, row.body)}
                    </p>
                    {row.proposed && (
                      <div className="border-warning mt-4 border-l-4 pl-3">
                        <p className="text-sm font-medium">{t(row.proposed.status === 'pending' ? 'templates.waiting' : 'templates.refused')}</p>
                        <p lang={language === 'hi' ? 'hi' : 'en'} className="mt-2 leading-relaxed whitespace-pre-line">
                          {shown(row, row.proposed.body)}
                        </p>
                        {row.proposed.status === 'pending' && env.CHANNEL_PROVIDER === 'simulated' && (
                          <>
                            <p className="text-muted mt-3 mb-2 text-sm">{t('templates.playNote')}</p>
                            <div className="flex flex-wrap gap-2">
                              <ActionButton label={t('templates.playApprove')} run={decideTemplate.bind(null, row.id, true)} />
                              <ActionButton label={t('templates.playRefuse')} run={decideTemplate.bind(null, row.id, false)} />
                            </div>
                          </>
                        )}
                        <div className="mt-2">
                          <ActionButton label={t('templates.withdraw')} run={dropProposal.bind(null, row.id)} />
                        </div>
                      </div>
                    )}
                    {row.proposed?.status !== 'pending' && (
                      <details className="mt-1">
                        <summary className="text-link min-h-11 cursor-pointer py-3 text-sm">
                          {t('templates.edit')} <span className="sr-only">{t(`templates.title_${row.name}`)}</span>
                        </summary>
                        <p className="text-muted mb-2 text-sm">{t('templates.values', { values: row.values.map((value, index) => `{{${index + 1}}} ${t(`templates.value_${value}`)}`).join(', ') })}</p>
                        <TextAction label={t('templates.wording')} submit={t('templates.submit')} initial={row.proposed?.body ?? row.body} run={proposeTemplate.bind(null, row.id)} />
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Allowed>
    </>
  );
}
