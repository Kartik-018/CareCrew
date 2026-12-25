'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { ROLES } from '@carecrew/core';
import { OfficeProblem, type Office, type Problem } from '@carecrew/office';
import { getOffice, ROLE_COOKIE } from './staff';

export type ActionResult = { ok: true } | { ok: false; reason?: string; problem?: Problem };

/** Runs one change. The Office checks the role again here, so a hidden button is never the only protection. */
async function change(work: (office: Office) => Promise<{ decision: string; violations: { reason: string }[] } | void>): Promise<ActionResult> {
  try {
    const verdict = await work(await getOffice());
    if (verdict && verdict.decision !== 'send') return { ok: false, reason: verdict.violations.map((violation) => violation.reason).join('. ') };
    return { ok: true };
  } catch (error) {
    return { ok: false, problem: error instanceof OfficeProblem ? error.problem : undefined };
  } finally {
    revalidatePath('/', 'layout');
  }
}

export async function chooseDemoRole(role: string): Promise<void> {
  const known = ROLES.find((item) => item === role);
  if (known) (await cookies()).set(ROLE_COOKIE, known, { sameSite: 'lax', httpOnly: true, path: '/' });
  revalidatePath('/', 'layout');
}

export async function replyAction(conversationId: string, text: string): Promise<ActionResult> {
  return change((office) => office.reply(conversationId, text));
}
export async function pauseAction(conversationId: string, paused: boolean): Promise<ActionResult> {
  return change((office) => office.setPaused(conversationId, paused));
}
export async function answerAction(handoffId: string, text: string): Promise<ActionResult> {
  return change((office) => office.answerClinical(handoffId, text));
}
export async function handledAction(handoffId: string): Promise<ActionResult> {
  return change((office) => office.markHandled(handoffId));
}
export async function approveAction(approvalId: string, text: string): Promise<ActionResult> {
  return change((office) => office.approve(approvalId, text));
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
