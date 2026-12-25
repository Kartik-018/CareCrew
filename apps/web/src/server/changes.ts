import 'server-only';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { fromIst } from '@carecrew/core';
import { OfficeProblem, type DeskOptions, type Problem } from '@carecrew/office';
import type { Verdict } from '@carecrew/safety';
import { getDesk } from './staff';

export interface DeskResult {
  ok: boolean;
  problem?: Problem;
  /** The change is saved, but the patient could not be messaged. */
  notSent?: boolean;
  reason?: string;
  /** Something the person should know, shown instead of "Saved". */
  message?: string;
  /** An address to hand over, shown under the message. */
  link?: string;
}

/** Runs one change and explains only known problems to the person. */
export async function explain(work: () => Promise<unknown>): Promise<DeskResult> {
  try {
    await work();
    return { ok: true };
  } catch (error) {
    // Going to the sign-in page is not a failure.
    unstable_rethrow(error);
    if (error instanceof z.ZodError) return { ok: false, problem: 'invalid' };
    return { ok: false, problem: error instanceof OfficeProblem ? error.problem : undefined };
  } finally {
    revalidatePath('/', 'layout');
  }
}

/** Runs one change at one desk. The desk checks the role. */
export const at = <D>(Type: new (options: DeskOptions) => D, work: (desk: D) => Promise<unknown>): Promise<DeskResult> => explain(async () => work(await getDesk(Type)));

/** For changes that also message the patient. Says so if the message did not go out. */
export async function atAndTell<D>(Type: new (options: DeskOptions) => D, work: (desk: D) => Promise<Verdict | undefined>): Promise<DeskResult> {
  let verdict: Verdict | undefined;
  const result = await at(Type, async (desk) => {
    verdict = await work(desk);
  });
  if (!result.ok || verdict?.decision === 'send') return result;
  return { ok: true, notSent: true, reason: verdict?.violations.map((violation) => violation.reason).join('. ') };
}

export const text = (form: FormData, name: string): string | undefined => {
  const value = form.get(name);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
};

/** A date and time typed in the clinic, which is always India time. */
export function istTime(date: string | undefined, time: string | undefined): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(`${date} ${time}`)?.slice(1).map(Number);
  if (!parts) throw new OfficeProblem('invalid');
  return fromIst(...(parts as [number, number, number, number, number])).toISOString();
}

/** Indian numbers can be typed without the country code. */
export const phoneNumber = z.string().transform((value) => value.replace(/[\s-]/g, '')).transform((value) => (/^\d{10}$/.test(value) ? `+91${value}` : value)).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));

/** Rupees typed by a person, in paise. */
export const rupees = z.coerce.number().nonnegative().max(10_000_000).transform((value) => Math.round(value * 100));
