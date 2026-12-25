import type { Pending } from '@carecrew/core';
import { wording } from '../wording';
import { isOpen, type AgentInput, type AgentResult } from './types';

type Identity = Extract<Pending, { kind: 'identity' }>;
const CANNOT_CONFIRM = 'The patient could not be confirmed. Check who they are before sharing anything';

/** Asks for the SMS code. Someone we cannot check is passed to staff instead. */
export async function askWhoYouAre({ tools, language }: AgentInput, target: Pick<Identity, 'goal' | 'targetId'>, prefix = ''): Promise<AgentResult> {
  const check = await tools.use('startIdentityCheck', {});
  if ('refused' in check) return { needsStaff: check.refused === 'locked' ? CANNOT_CONFIRM : 'There is no date of birth on record, so the patient could not be confirmed' };
  return { reply: prefix + wording.askCode[language](), pending: { kind: 'identity', step: 'code', ...target, ...check } };
}

/** Checks one answer. Returns `confirmed` after both the code and the date of birth were right. */
export async function checkWhoYouAre(input: AgentInput, pending: Identity): Promise<'confirmed' | AgentResult | undefined> {
  const { answer, tools, language, now } = input;
  if (!answer) return undefined;
  if (!isOpen(pending, now)) return askWhoYouAre(input, pending, `${wording.codeExpired[language]()} `);
  const result =
    answer.kind === 'code' ? await tools.use('checkCode', { code: answer.code, codeHash: pending.codeHash }) : answer.kind === 'birth_date' ? await tools.use('checkBirthDate', { birthDate: answer.birthDate }) : undefined;
  if (!result) return undefined;
  if (result.locked) return { needsStaff: CANNOT_CONFIRM };
  if (!result.ok) return { reply: wording.doesNotMatch[language](), pending };
  return pending.step === 'code' ? { reply: wording.askBirthDate[language](), pending: { ...pending, step: 'birth_date' } } : 'confirmed';
}
