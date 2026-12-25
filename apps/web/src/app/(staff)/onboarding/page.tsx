import { Circle, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { SetupDesk, type SetupStep } from '@carecrew/office';
import { Allowed, PageTitle } from '@/components/page-parts';
import { AgentsSection } from '@/components/sections/agents';
import { ClinicSection } from '@/components/sections/clinic';
import { ConsentTextsSection } from '@/components/sections/consent-texts';
import { DoctorsSection } from '@/components/sections/doctors';
import { KnowledgeSection } from '@/components/sections/knowledge';
import { StaffSection } from '@/components/sections/staff';
import { getDesk } from '@/server/staff';

const STEPS = ['clinic', 'doctors', 'knowledge', 'staff', 'agents', 'consent'] as const satisfies readonly SetupStep[];

/** Everything a new clinic fills in, one step at a time. The same forms are in Settings later. */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const [query, locale, t] = await Promise.all([searchParams, getLocale(), getTranslations('onboarding')]);
  const sections = {
    clinic: <ClinicSection />,
    doctors: <DoctorsSection />,
    knowledge: <KnowledgeSection />,
    staff: <StaffSection />,
    agents: <AgentsSection locale={locale} />,
    consent: <ConsentTextsSection />,
  };
  return (
    <>
      <PageTitle title={t('title')} intro={t('intro')} />
      <Allowed permission="staff.manage">
        {async () => {
          const progress = await (await getDesk(SetupDesk)).progress();
          const step = STEPS.find((item) => item === query.step) ?? STEPS.find((item) => !progress[item]) ?? 'clinic';
          const position = STEPS.indexOf(step);
          const done = STEPS.filter((item) => progress[item]).length;
          const [before, after] = [STEPS[position - 1], STEPS[position + 1]];
          return (
            <>
              <section className="card mb-6">
                <p className="font-medium">{t('progress', { done, total: STEPS.length })}</p>
                <div role="progressbar" aria-label={t('title')} aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={done} className="bg-border mt-2 h-2 overflow-hidden rounded-full">
                  <div className="bg-primary h-full rounded-full transition-[width]" style={{ width: `${(done / STEPS.length) * 100}%` }} />
                </div>
                {done === STEPS.length && (
                  <p className="mt-3 flex flex-wrap items-center gap-3">
                    {t('allDone')}
                    <Link href="/simulator" className="button-quiet">
                      {t('trySimulator')}
                    </Link>
                  </p>
                )}
                <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {STEPS.map((item) => {
                    const Icon = progress[item] ? CircleCheck : Circle;
                    return (
                      <li key={item}>
                        <Link href={`/onboarding?step=${item}`} aria-current={item === step ? 'step' : undefined} className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-sm ${item === step ? 'border-primary font-semibold' : 'border-border hover:bg-background'}`}>
                          <Icon aria-hidden className={`size-5 shrink-0 ${progress[item] ? 'text-success' : 'text-muted'}`} />
                          {t(item)}
                          <span className="sr-only">{t(progress[item] ? 'stepDone' : 'stepOpen')}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </section>
              <h2 className="text-2xl font-semibold">{t(step)}</h2>
              <p className="text-muted mt-1 mb-4">{t(`${step}_text`)}</p>
              {sections[step]}
              <div className="mt-6 flex flex-wrap gap-3">
                {before && (
                  <Link href={`/onboarding?step=${before}`} className="button-quiet">
                    {t('back')}
                  </Link>
                )}
                {after && (
                  <Link href={`/onboarding?step=${after}`} className="button-primary">
                    {t('next')}
                  </Link>
                )}
              </div>
            </>
          );
        }}
      </Allowed>
    </>
  );
}
