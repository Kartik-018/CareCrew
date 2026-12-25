import { ArrowLeft, FileText, MessageCircle, Phone } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { istDateKey } from '@carecrew/core';
import { PatientDesk } from '@carecrew/office';
import { ActionButton, ActionForm } from '@/components/actions';
import { Allowed, Badge, Field, Fold } from '@/components/page-parts';
import { PatientFields } from '@/components/patient-fields';
import { Time } from '@/components/time';
import { savePatient, setConsent } from '@/server/desk-actions';
import { getRuntime } from '@/server/runtime';
import { askPrivacy } from '@/server/setup-actions';
import { getDesk } from '@/server/staff';

const LANGUAGES = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish' };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { clock }, t] = await Promise.all([params, getRuntime(), getTranslations()]);
  return (
    <Allowed permission="patients.view">
      {async () => {
        const desk = await getDesk(PatientDesk);
        const patient = await desk.profile(id).catch(() => notFound());
        const canEdit = desk.allows('patients.edit');
        const purposes = (['care', 'marketing', 'guardian'] as const).filter((purpose) => purpose !== 'guardian' || patient.guardian);
        const facts = [
          { label: t('patients.birthDate'), value: patient.dateOfBirth && <Time at={`${patient.dateOfBirth}T00:00:00Z`} dateOnly /> },
          { label: t('patients.language'), value: LANGUAGES[patient.language] },
          { label: t('patients.insurer'), value: patient.insurer },
          { label: t('patients.guardian'), value: patient.guardian && [patient.guardian.name, patient.guardian.phone].filter(Boolean).join(', ') },
        ];
        return (
          <>
            <Link href="/patients" className="text-muted hover:text-text inline-flex min-h-11 items-center gap-2 text-sm">
              <ArrowLeft aria-hidden className="size-4" />
              {t('patients.back')}
            </Link>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-3xl font-semibold">{patient.name}</h1>
                <p className="text-muted mt-1">
                  {patient.phone ?? t('staff.noPhone')}
                  {patient.age !== undefined && ` · ${t('patients.age', { age: patient.age })}`}
                </p>
                <p className="mt-2 flex flex-wrap gap-2">
                  <Badge tone={patient.phoneConfirmed ? 'good' : 'plain'}>{t(patient.phoneConfirmed ? 'patients.confirmed' : 'patients.notConfirmed')}</Badge>
                  {patient.optedOut && <Badge tone="wait">{t('patients.optedOut')}</Badge>}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {patient.phone && (
                  <a href={`tel:${patient.phone}`} className="button-quiet">
                    <Phone aria-hidden className="size-4" />
                    {t('patients.call')}
                  </a>
                )}
                {patient.conversationId && (
                  <Link href={`/inbox/${patient.conversationId}`} className="button-primary">
                    <MessageCircle aria-hidden className="size-4" />
                    {t('patients.messages')}
                  </Link>
                )}
              </div>
            </div>
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <section>
                <h2 className="mb-3 text-xl font-semibold">{t('patients.history')}</h2>
                <ol className="card divide-border divide-y p-0!">
                  {patient.timeline.map((entry) => {
                    const state = `patients.${entry.kind}_${entry.state}` as Parameters<typeof t>[0];
                    return (
                      <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3 sm:px-5">
                        <span>
                          <span className="font-medium">{t(state)}</span>
                          {entry.text && <span className="text-muted block text-sm">{entry.text}</span>}
                        </span>
                        <Time at={entry.at} />
                      </li>
                    );
                  })}
                  {patient.timeline.length === 0 && <li className="text-muted p-5">{t('patients.noHistory')}</li>}
                </ol>
              </section>
              <div className="space-y-5">
                <section className="card">
                  <h2 className="text-lg font-semibold">{t('patients.details')}</h2>
                  <dl className="mt-2 space-y-2 text-sm">
                    {facts.map((fact) => (
                      <div key={fact.label} className="flex justify-between gap-4">
                        <dt className="text-muted">{fact.label}</dt>
                        <dd className="text-right">{fact.value ?? t('patients.notGiven')}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section className="card">
                  <h2 className="text-lg font-semibold">{t('patients.consents')}</h2>
                  <ul className="mt-2 space-y-4">
                    {purposes.map((purpose) => {
                      const latest = patient.consents.find((consent) => consent.purpose === purpose);
                      return (
                        <li key={purpose} className="text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">{t(`patients.purpose_${purpose}`)}</span>
                            <Badge tone={latest?.granted ? 'good' : 'plain'}>{t(latest ? (latest.granted ? 'patients.agreed' : 'patients.refused') : 'patients.notAsked')}</Badge>
                          </div>
                          {latest && (
                            <p className="text-muted mt-1">
                              {latest.text} {t(`patients.channel_${latest.channel}`)}, <Time at={latest.at} />
                            </p>
                          )}
                          {canEdit && (
                            <div className="mt-2">
                              <ActionButton key={String(latest?.granted)} label={t(latest?.granted ? 'patients.withdraw' : 'patients.agree')} run={setConsent.bind(null, patient.id, purpose, !latest?.granted)} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
                {patient.documents && (
                  <section className="card">
                    <h2 className="text-lg font-semibold">{t('patients.documents')}</h2>
                    {patient.documents.length === 0 && <p className="text-muted mt-2 text-sm">{t('patients.noDocuments')}</p>}
                    <ul className="mt-1">
                      {patient.documents.map((document) => (
                        <li key={document.id}>
                          <a href={`/documents/${document.id}`} target="_blank" rel="noreferrer" className="hover:text-primary flex min-h-11 items-center gap-2 text-sm">
                            <FileText aria-hidden className="size-4 shrink-0" />
                            <span className="min-w-0 flex-1 truncate">{document.title}</span>
                            <Time at={document.at} dateOnly />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
            {canEdit && (
              <div className="mt-5">
                <Fold title={t('patients.edit')}>
                  <ActionForm submit={t('patients.save')} run={savePatient.bind(null, patient.id)} keep>
                    <PatientFields patient={patient} today={istDateKey(clock.now())} />
                  </ActionForm>
                </Fold>
                <Fold title={t('privacy.ask')}>
                  <p className="text-muted mb-4 text-sm">{t('privacy.askIntro')}</p>
                  <ActionForm submit={t('privacy.askSubmit')} run={askPrivacy.bind(null, patient.id)}>
                    <Field label={t('privacy.askKind')}>
                      <select name="kind" className="field">
                        {(['export', 'correct', 'erase'] as const).map((kind) => (
                          <option key={kind} value={kind}>
                            {t(`privacy.kind_${kind}`)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t('privacy.askNote')}>
                      <textarea name="note" className="field min-h-20 py-2" maxLength={1_000} />
                    </Field>
                  </ActionForm>
                </Fold>
              </div>
            )}
          </>
        );
      }}
    </Allowed>
  );
}
