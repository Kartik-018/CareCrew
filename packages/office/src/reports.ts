import type { Report } from '@carecrew/core';
import type { Verdict } from '@carecrew/safety';
import { Desk, type PatientSummary } from './desk';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const SIGNATURES = [
  { type: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
] as const;
export type StoredFileType = (typeof SIGNATURES)[number]['type'];

/** The real type of a file, from its first bytes. The name and type a browser sends can be wrong or false. */
export function fileTypeOf(content: Uint8Array): StoredFileType | undefined {
  return SIGNATURES.find(({ bytes }) => bytes.every((byte, index) => content[index] === byte))?.type;
}

export function checkFile(content: Uint8Array): StoredFileType {
  const type = fileTypeOf(content);
  if (!type) throw new Error('Use a PDF, JPG or PNG file');
  if (content.length > MAX_FILE_BYTES) throw new Error('This file is larger than 10 MB');
  return type;
}

export interface ReportCard {
  id: string;
  patient: PatientSummary;
  /** Missing for staff who may see the status only, because the name of a test can say a lot. */
  title?: string;
  status: Report['status'];
  hasFile: boolean;
  at: string;
}

/** Lab and test reports. The Reports agent delivers them after an identity check. */
export class ReportDesk extends Desk {
  async list(): Promise<ReportCard[]> {
    await this.require('reports.view_status', 'reports');
    const [reports, patients] = await Promise.all([this.store.reports.list({ orderBy: 'updatedAt', descending: true }), this.visiblePatients()]);
    await this.audit('view', 'reports');
    return reports.flatMap((report) => {
      const patient = patients.get(report.patientId);
      return patient ? [{ id: report.id, patient: this.summary(patient), title: this.allows('reports.view_contents') ? report.title : undefined, status: report.status, hasFile: report.fileKey !== undefined, at: report.updatedAt }] : [];
    });
  }

  /** Adds a finished report and tells the patient that it is ready. */
  async add(patientId: string, title: string, content: Uint8Array): Promise<Verdict | undefined> {
    await this.require('reports.upload', 'reports');
    const patient = await this.openPatient(patientId);
    checkFile(content);
    const fileKey = await this.files.put(this.staff.clinicId, content);
    const report = await this.store.reports.insert({ ...this.stamp(), patientId: patient.id, title: this.textOf(title), status: 'ready', fileKey });
    await this.audit('create', 'reports', report.id, patient.id);
    return this.pipeline.outreach.reportReady(this.staff.clinicId, report.id);
  }

  /** Attaches the file to a report that was being processed, and tells the patient. */
  async finish(reportId: string, content: Uint8Array): Promise<Verdict | undefined> {
    await this.require('reports.upload', 'reports', reportId);
    const report = await this.#open(reportId);
    checkFile(content);
    const fileKey = await this.files.put(this.staff.clinicId, content);
    await this.store.reports.update(reportId, { fileKey, status: 'ready', updatedAt: this.now() });
    await this.audit('update', 'reports', reportId, report.patientId, 'Ready');
    return this.pipeline.outreach.reportReady(this.staff.clinicId, reportId);
  }

  async remind(reportId: string): Promise<Verdict | undefined> {
    await this.require('reports.view_status', 'reports', reportId);
    const report = await this.#open(reportId);
    await this.audit('message', 'reports', reportId, report.patientId);
    return this.pipeline.outreach.reportReady(this.staff.clinicId, reportId);
  }

  async open(reportId: string): Promise<{ content: Uint8Array; type: StoredFileType }> {
    await this.require('reports.view_contents', 'reports', reportId);
    const report = await this.#open(reportId);
    const content = report.fileKey === undefined ? undefined : await this.files.get(this.staff.clinicId, report.fileKey);
    if (!content) throw new Error('This report has no file yet');
    await this.audit('view', 'reports', reportId, report.patientId, 'Opened the report');
    return { content, type: checkFile(content) };
  }

  async #open(reportId: string): Promise<Report> {
    const report = await this.store.reports.get(reportId);
    if (!report) throw new Error('This report does not exist');
    await this.openPatient(report.patientId);
    return report;
  }
}
