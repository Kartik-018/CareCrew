import { FileText } from 'lucide-react';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ReportDesk } from '@carecrew/office';
import { ActionButton, ActionForm } from '@/components/actions';
import { Allowed, Empty, Field, Fold, LatestOnly, PageTitle } from '@/components/page-parts';
import { PatientPicker } from '@/components/patient-picker';
import { Time } from '@/components/time';
import { addReport, finishReport, remindReport } from '@/server/desk-actions';
import { getDesk } from '@/server/staff';

const FILES = 'application/pdf,image/jpeg,image/png';
const ORDER = ['ready', 'processing', 'shared', 'viewed'] as const;

export default async function ReportsPage() {
  const t = await getTranslations();
  return (
    <>
      <PageTitle title={t('nav.reports')} intro={t('reports.intro')} />
      <Allowed permission="reports.view_status">
        {async () => {
          const desk = await getDesk(ReportDesk);
          const reports = await desk.list();
          const canUpload = desk.allows('reports.upload');
          const canOpen = desk.allows('reports.view_contents');
          return (
            <>
              {canUpload && (
                <Fold title={t('reports.add')}>
                  <ActionForm submit={t('reports.addSubmit')} run={addReport}>
                    <PatientPicker />
                    <Field label={t('reports.name')}>
                      <input name="title" className="field" required maxLength={200} />
                    </Field>
                    <Field label={t('reports.file')} hint={t('reports.fileHint')}>
                      <input name="file" type="file" className="field py-2" required accept={FILES} />
                    </Field>
                  </ActionForm>
                </Fold>
              )}
              {reports.length === 0 && <Empty>{t('reports.none')}</Empty>}
              {ORDER.map((status) => {
                const group = reports.filter((report) => report.status === status);
                if (group.length === 0) return null;
                return (
                  <section key={status} className="mb-7">
                    <h2 className="text-xl font-semibold">
                      {t(`reports.${status}`)} <span className="text-muted font-sans text-base font-normal">{group.length}</span>
                    </h2>
                    <p className="text-muted mb-3 text-sm">{t(`reports.${status}Hint`)}</p>
                    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {group.map((report) => (
                        <li key={report.id} className="card">
                          <Link href={`/patients/${report.patient.id}`} className="hover:text-primary font-medium">
                            {report.patient.name}
                          </Link>
                          <p className="text-sm">{report.title ?? <span className="text-muted">{t('reports.hiddenName')}</span>}</p>
                          <Time at={report.at} />
                          <div className="mt-2 flex flex-wrap items-start gap-2">
                            {canOpen && report.hasFile && (
                              <a href={`/reports/${report.id}/file`} target="_blank" rel="noreferrer" className="button-quiet">
                                <FileText aria-hidden className="size-4" />
                                {t('reports.open')}
                              </a>
                            )}
                            {status === 'ready' && <ActionButton label={t('reports.remind')} run={remindReport.bind(null, report.id)} />}
                          </div>
                          {canUpload && status === 'processing' && (
                            <details className="mt-2">
                              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">{t('reports.finish')}</summary>
                              <ActionForm submit={t('reports.addSubmit')} run={finishReport.bind(null, report.id)}>
                                <Field label={t('reports.file')} hint={t('reports.fileHint')}>
                                  <input name="file" type="file" className="field py-2" required accept={FILES} />
                                </Field>
                              </ActionForm>
                            </details>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
              <LatestOnly shown={reports.filter((report) => report.status === 'shared' || report.status === 'viewed').length} />
            </>
          );
        }}
      </Allowed>
    </>
  );
}
