import { getTranslations } from 'next-intl/server';
import { ActionButton, TextAction } from '@/components/actions';
import { Allowed, Empty, PageTitle } from '@/components/page-parts';
import { Time } from '@/components/time';
import { getOffice } from '@/server/staff';
import { answerAction, askToVisitAction, handledAction } from '@/server/staff-actions';

export default async function ClinicalPage() {
  const t = await getTranslations();
  return (
    <>
      <PageTitle title={t('nav.clinical')} intro={t('clinical.intro')} />
      <Allowed permission="clinical.view">
        {async () => {
          const questions = await (await getOffice()).clinicalInbox();
          if (questions.length === 0) return <Empty>{t('staff.empty')}</Empty>;
          return (
            <ul className="grid gap-4 lg:grid-cols-2">
              {questions.map((question) => (
                <li key={question.id} className="card">
                  <div className="flex flex-wrap justify-between gap-2">
                    <p className="font-medium">
                      {question.patient.name} <span className="text-muted font-normal">{question.patient.phone}</span>
                    </p>
                    <Time at={question.at} />
                  </div>
                  <blockquote className="border-accent my-4 border-l-4 pl-4 text-lg">{question.text ?? t('clinical.unread')}</blockquote>
                  <TextAction label={t('staff.reply')} submit={t('clinical.answer')} run={answerAction.bind(null, question.id)} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <ActionButton label={t('clinical.askToVisit')} run={askToVisitAction.bind(null, question.id)} />
                    <ActionButton label={t('clinical.done')} run={handledAction.bind(null, question.id)} />
                  </div>
                </li>
              ))}
            </ul>
          );
        }}
      </Allowed>
    </>
  );
}
