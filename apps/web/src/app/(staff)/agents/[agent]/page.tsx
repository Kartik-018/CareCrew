import { ArrowLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SetupDesk } from '@carecrew/office';
import { ActionForm } from '@/components/actions';
import { AgentIcon, CrewSteps } from '@/components/crew-steps';
import { formatter } from '@/components/format';
import { Allowed, Badge, Field } from '@/components/page-parts';
import { isForStaff, LANGUAGES } from '@/components/sections/agents';
import { saveAgent } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

function Choice({ type, name, value, isChosen, label, hint }: { type: 'radio' | 'checkbox'; name: string; value: string; isChosen: boolean; label: string; hint?: string }) {
  return (
    <label className="border-border has-checked:border-primary flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3">
      <input type={type} name={name} value={value} defaultChecked={isChosen} className="accent-primary mt-0.5 size-5 shrink-0" />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="text-muted block text-sm">{hint}</span>}
      </span>
    </label>
  );
}
function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{title}</legend>
      <div className="space-y-2">{children}</div>
      {hint && <p className="text-muted mt-2 text-sm">{hint}</p>}
    </fieldset>
  );
}

export default async function AgentPage({ params }: { params: Promise<{ agent: string }> }) {
  const [{ agent }, locale, t] = await Promise.all([params, getLocale(), getTranslations()]);
  const time = formatter(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <Allowed permission="agents.manage">
      {async () => {
        const card = (await (await getDesk(SetupDesk)).agents()).find((item) => item.agent === agent) ?? notFound();
        const isSimple = isForStaff(card.agent);
        return (
          <>
            <Link href="/agents" className="text-muted hover:text-text inline-flex min-h-11 items-center gap-2 text-sm">
              <ArrowLeft aria-hidden className="size-4" />
              {t('agentPage.back')}
            </Link>
            <div className="mb-5 flex items-start gap-3">
              <AgentIcon agent={card.agent} />
              <div>
                <h1 className="flex flex-wrap items-center gap-3 text-3xl font-semibold">
                  {t(`agents.${card.agent}`)}
                  <Badge tone={card.enabled ? 'good' : 'wait'}>{t(card.isAlwaysOn ? 'agentPage.alwaysOn' : card.enabled ? 'agentPage.on' : 'agentPage.off')}</Badge>
                </h1>
                <p className="text-muted mt-1">{t(`agentPage.about_${card.agent}`)}</p>
              </div>
            </div>
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
              <section className="card">
                <h2 className="mb-4 text-xl font-semibold">{t('agentPage.settings')}</h2>
                {card.isAlwaysOn ? (
                  <p className="flex items-start gap-3">
                    <ShieldCheck aria-hidden className="text-success size-5 shrink-0" />
                    {t('agentPage.alwaysOnWhy')}
                  </p>
                ) : (
                  <ActionForm submit={t('staff.save')} run={saveAgent.bind(null, card.agent)} keep>
                    <Choice type="checkbox" name="enabled" value="on" isChosen={card.enabled} label={t('agentPage.enabled')} hint={isSimple ? undefined : t('agentPage.enabledHint')} />
                    <div hidden={isSimple} className="space-y-6">
                      <Group title={t('agentPage.autonomy')}>
                        {(['draft_only', 'auto_safe', 'full_auto'] as const).map((level) => (
                          <Choice key={level} type="radio" name="autonomy" value={level} isChosen={card.autonomy === level} label={t(`agentPage.${level}`)} hint={t(`agentPage.${level}_hint`)} />
                        ))}
                      </Group>
                      <Group title={t('agentPage.when')} hint={t('agentPage.whenHint')}>
                        <Choice type="radio" name="when" value="always" isChosen={!card.hours} label={t('agentPage.allDay')} />
                        <Choice type="radio" name="when" value="hours" isChosen={card.hours !== undefined} label={t('agentPage.hours')} />
                        <div className="grid max-w-sm grid-cols-2 gap-3">
                          <Field label={t('agentPage.from')}>
                            <input name="start" type="time" required className="field" defaultValue={card.hours?.start ?? '09:00'} />
                          </Field>
                          <Field label={t('agentPage.to')}>
                            <input name="end" type="time" required className="field" defaultValue={card.hours?.end ?? '20:00'} />
                          </Field>
                        </div>
                      </Group>
                      <Group title={t('agentPage.languages')} hint={t('agentPage.languagesHint')}>
                        {(['en', 'hi', 'hinglish'] as const).map((language) => (
                          <Choice key={language} type="checkbox" name="languages" value={language} isChosen={card.languages?.includes(language) ?? true} label={LANGUAGES[language]} />
                        ))}
                      </Group>
                      <Group title={t('agentPage.tone')} hint={t('agentPage.toneHint')}>
                        {(['warm', 'formal'] as const).map((tone) => (
                          <Choice key={tone} type="radio" name="tone" value={tone} isChosen={card.tone === tone} label={t(`agentPage.${tone}`)} />
                        ))}
                      </Group>
                    </div>
                  </ActionForm>
                )}
              </section>
              <div className="space-y-5">
                {!card.isAlwaysOn && !isSimple && (
                  <section className="card">
                    <h2 className="text-lg font-semibold">{t('agentPage.templates')}</h2>
                    {card.templates.length === 0 && <p className="text-muted mt-2 text-sm">{t('agentPage.noTemplates')}</p>}
                    <ul className="mt-1">
                      {card.templates.map((name) => (
                        <li key={name}>
                          <Link href={`/templates#${name}`} className="text-link flex min-h-11 items-center underline-offset-2 hover:underline">
                            {t(`templates.title_${name}`)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {!isSimple && (
                  <section className="card">
                    <h2 className="mb-3 text-lg font-semibold">{t('agentPage.recent')}</h2>
                    {card.recent.length === 0 ? <p className="text-muted text-sm">{t('agentPage.noRecent')}</p> : <CrewSteps steps={card.recent.map((step) => ({ ...step, time: time.format(new Date(step.at)) }))} />}
                  </section>
                )}
              </div>
            </div>
          </>
        );
      }}
    </Allowed>
  );
}
