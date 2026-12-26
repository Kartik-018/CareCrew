'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { OfficeProblem, type Office, type Problem } from '@carecrew/office';
import { staffText } from '@/i18n/staff-text';
import { getOffice } from './staff';

export type ActionResult = { ok: true; message?: string } | { ok: false; reason?: string; problem?: Problem };

/** Runs one change. The Office checks the role again here, so a hidden button is never the only protection. */
async function change(work: (office: Office) => Promise<{ decision: string; violations: { reason: string }[] } | void>): Promise<ActionResult> {
  try {
    const verdict = await work(await getOffice());
    if (verdict && verdict.decision !== 'send') return { ok: false, reason: staffText(await getLocale(), verdict.violations.map((violation) => violation.reason).join('. ')) };
    return { ok: true };
  } catch (error) {
    // Going to the sign-in page is not a failure.
    unstable_rethrow(error);
    return { ok: false, problem: error instanceof OfficeProblem ? error.problem : undefined };
  } finally {
    revalidatePath('/', 'layout');
  }
}

export async function replyAction(conversationId: string, text: string): Promise<ActionResult> {
  return change((office) => office.reply(conversationId, text));
}
export async function finishTaskAction(handoffId: string): Promise<ActionResult> {
  return change((office) => office.finishTask(handoffId));
}
export async function pauseAction(conversationId: string, paused: boolean): Promise<ActionResult> {
  return change((office) => office.setPaused(conversationId, paused));
}
export async function answerAction(handoffId: string, text: string): Promise<ActionResult> {
  return change((office) => office.answerClinical(handoffId, text));
}
export async function askToVisitAction(handoffId: string): Promise<ActionResult> {
  return change((office) => office.askToVisit(handoffId));
}
export async function handledAction(handoffId: string): Promise<ActionResult> {
  return change((office) => office.markHandled(handoffId));
}
export async function approveAction(approvalId: string, text: string): Promise<ActionResult> {
  return change((office) => office.approve(approvalId, text));
}
export async function approveRoutineAction(): Promise<ActionResult> {
  let count = { sent: 0, left: 0 };
  const result = await change(async (office) => {
    count = await office.approveRoutine();
  });
  return result.ok ? { ok: true, message: (await getTranslations('approvals'))('routineSent', count) } : result;
}
export async function rejectAction(approvalId: string, note: string): Promise<ActionResult> {
  return change((office) => office.reject(approvalId, note));
}
export async function acknowledgeAction(alertId: string): Promise<ActionResult> {
  return change((office) => office.acknowledgeEmergency(alertId));
}
export async function closeEmergencyAction(alertId: string, note: string): Promise<ActionResult> {
  return change((office) => office.closeEmergency(alertId, note));
}
