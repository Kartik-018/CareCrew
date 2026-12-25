'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fromIst } from '@carecrew/core';
import { BillDesk, CareDesk, FeedbackDesk, OfficeProblem, PatientDesk, ReportDesk, VisitDesk, type DeskOptions, type Problem } from '@carecrew/office';
import type { Verdict } from '@carecrew/safety';
import { getDesk } from './staff';

export interface DeskResult {
  ok: boolean;
  problem?: Problem;
  /** The change is saved, but the patient could not be messaged. */
  notSent?: boolean;
  reason?: string;
}

/** Runs one change at one desk. The desk checks the role, and only known problems are explained to the person. */
async function at<D>(Type: new (options: DeskOptions) => D, work: (desk: D) => Promise<unknown>): Promise<DeskResult> {
  try {
    await work(await getDesk(Type));
    return { ok: true };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, problem: 'invalid' };
    return { ok: false, problem: error instanceof OfficeProblem ? error.problem : undefined };
  } finally {
    revalidatePath('/', 'layout');
  }
}

/** For changes that also message the patient. Says so if the message did not go out. */
async function atAndTell<D>(Type: new (options: DeskOptions) => D, work: (desk: D) => Promise<Verdict | undefined>): Promise<DeskResult> {
  let verdict: Verdict | undefined;
  const result = await at(Type, async (desk) => {
    verdict = await work(desk);
  });
  if (!result.ok || verdict?.decision === 'send') return result;
  return { ok: true, notSent: true, reason: verdict?.violations.map((violation) => violation.reason).join('. ') };
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
};
/** A date and time typed in the clinic, which is always India time. */
function istTime(date: string | undefined, time: string | undefined): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(`${date} ${time}`)?.slice(1).map(Number);
  if (!parts) throw new OfficeProblem('invalid');
  return fromIst(...(parts as [number, number, number, number, number])).toISOString();
}
async function fileFrom(form: FormData): Promise<Uint8Array> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) throw new OfficeProblem('no_file');
  return new Uint8Array(await file.arrayBuffer());
}

export async function findPatients(query: string): Promise<{ id: string; name: string; phone: string }[]> {
  const found = await (await getDesk(PatientDesk)).search(query, 8);
  return found.map(({ id, name, phone }) => ({ id, name, phone }));
}

const phone = z.string().transform((value) => value.replace(/[\s-]/g, '')).transform((value) => (/^\d{10}$/.test(value) ? `+91${value}` : value)).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
const patientForm = z.object({
  name: z.string().min(2).max(100),
  phone,
  dateOfBirth: z.iso.date().optional(),
  language: z.enum(['en', 'hi', 'hinglish']),
  insurer: z.string().max(100).optional(),
  guardianName: z.string().max(100).optional(),
  guardianPhone: phone.optional(),
});
function patientFrom(form: FormData) {
  const { guardianName, guardianPhone, ...details } = patientForm.parse(Object.fromEntries(Object.keys(patientForm.shape).map((name) => [name, text(form, name)])));
  return { ...details, guardian: guardianName ? { name: guardianName, phone: guardianPhone ?? details.phone } : undefined };
}
export async function addPatient(form: FormData): Promise<DeskResult> {
  let id: string | undefined;
  const result = await at(PatientDesk, async (desk) => (id = await desk.add(patientFrom(form))));
  if (id) redirect(`/patients/${id}`);
  return result;
}
export async function savePatient(patientId: string, form: FormData): Promise<DeskResult> {
  return at(PatientDesk, (desk) => desk.update(patientId, patientFrom(form)));
}
export async function setConsent(patientId: string, purpose: 'care' | 'marketing' | 'guardian', granted: boolean): Promise<DeskResult> {
  return at(PatientDesk, (desk) => desk.recordConsent(patientId, purpose, granted));
}

export async function bookVisit(doctorId: string, startsAt: string, form: FormData): Promise<DeskResult> {
  return at(VisitDesk, (desk) => desk.book(z.string().min(1).parse(text(form, 'patientId')), doctorId, startsAt));
}
export async function moveVisit(visitId: string, doctorId: string, startsAt: string): Promise<DeskResult> {
  return atAndTell(VisitDesk, (desk) => desk.move(visitId, doctorId, startsAt));
}
export async function cancelVisit(visitId: string): Promise<DeskResult> {
  let wasPast = false;
  const result = await atAndTell(VisitDesk, async (desk) => {
    const cancelled = await desk.cancel(visitId);
    wasPast = cancelled.wasPast;
    return cancelled.told;
  });
  // Nobody needs a message about a visit whose time has already passed.
  return result.ok && wasPast ? { ok: true } : result;
}
export async function completeVisit(visitId: string): Promise<DeskResult> {
  return at(VisitDesk, (desk) => desk.complete(visitId));
}
export async function missedVisit(visitId: string): Promise<DeskResult> {
  return atAndTell(VisitDesk, (desk) => desk.missed(visitId));
}

export async function addReport(form: FormData): Promise<DeskResult> {
  return atAndTell(ReportDesk, async (desk) => desk.add(z.string().min(1).parse(text(form, 'patientId')), text(form, 'title') ?? '', await fileFrom(form)));
}
export async function finishReport(reportId: string, form: FormData): Promise<DeskResult> {
  return atAndTell(ReportDesk, async (desk) => desk.finish(reportId, await fileFrom(form)));
}
export async function remindReport(reportId: string): Promise<DeskResult> {
  return atAndTell(ReportDesk, (desk) => desk.remind(reportId));
}

export async function addCarePlan(form: FormData): Promise<DeskResult> {
  return at(CareDesk, (desk) =>
    desk.add({
      patientId: z.string().min(1).parse(text(form, 'patientId')),
      kind: z.enum(['follow_up', 'vaccination', 'care_reminder']).parse(text(form, 'kind')),
      text: (text(form, 'text') ?? '').replace(/\s*[\r\n]+\s*/g, ' '),
      dueAt: istTime(text(form, 'date'), text(form, 'time') ?? '10:00'),
      repeatDays: z.coerce.number().int().min(1).max(365).optional().parse(text(form, 'repeatDays')),
    }),
  );
}
export async function stopCarePlan(planId: string): Promise<DeskResult> {
  return at(CareDesk, (desk) => desk.stop(planId));
}

export async function addBill(form: FormData): Promise<DeskResult> {
  return at(BillDesk, (desk) => {
    const rupees = z.coerce.number().positive().max(10_000_000).parse(text(form, 'amount'));
    return desk.add(z.string().min(1).parse(text(form, 'patientId')), text(form, 'description') ?? '', Math.round(rupees * 100), istTime(text(form, 'date'), '10:00'));
  });
}
export async function remindBill(billId: string): Promise<DeskResult> {
  return atAndTell(BillDesk, (desk) => desk.remind(billId));
}
export async function payBill(billId: string): Promise<DeskResult> {
  return at(BillDesk, (desk) => desk.markPaid(billId));
}
export async function setClaim(billId: string, form: FormData): Promise<DeskResult> {
  return at(BillDesk, (desk) => desk.setClaim(billId, z.enum(['none', 'submitted', 'approved', 'rejected']).parse(text(form, 'claim'))));
}

export async function resolveFeedback(feedbackId: string, note: string): Promise<DeskResult> {
  return at(FeedbackDesk, (desk) => desk.resolve(feedbackId, note));
}
