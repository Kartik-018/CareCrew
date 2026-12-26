import { DAY_MS } from '@carecrew/core';
import { wording } from '../wording';
import { bestMatches, quote, wordsIn } from './match';
import { inMs, isOpen, type AgentInput, type AgentResult, type Specialist } from './types';

const CHILD_DETAILS_VALID_MS = DAY_MS;

/** Asks the parent or guardian to agree with a code sent by SMS, so the agreement can be verified later. */
export async function askGuardian({ tools, language, clinic }: Pick<AgentInput, 'tools' | 'language' | 'clinic'>, doctorId?: string, prefix = ''): Promise<AgentResult> {
  const code = await tools.use('sendGuardianCode', {});
  return { reply: prefix + wording.guardianConsent[language](clinic.consentTexts.guardian[language]), asksGuardian: true, pending: { kind: 'guardian_code', doctorId, ...code } };
}

/** Collects what is needed before a visit: the child's details, a guardian's agreement and the registration form. */
export const preVisit: Specialist = {
  id: 'pre_visit',
  intents: ['prepare'],
  asks: ['child_details', 'guardian_code'],
  async handle(input) {
    const { pending, answer, tools, language, now, understanding, doctors } = input;
    if (pending?.kind === 'guardian_code' && answer?.kind === 'code') {
      if (!isOpen(pending, now)) return askGuardian(input, pending.doctorId);
      const result = await tools.use('recordGuardianConsent', { code: answer.code, codeHash: pending.codeHash });
      if (result.locked) return { needsStaff: 'The guardian could not be confirmed. Please call them' };
      if (!result.ok) return { reply: wording.doesNotMatch[language](), asksGuardian: true, pending };
      return { reply: wording.guardianThanks[language](), next: { intent: 'book', doctorId: pending.doctorId } };
    }
    if (pending?.kind === 'child_details' && answer?.kind === 'child') {
      const child = await tools.use('registerChild', { name: answer.name, birthDate: answer.birthDate });
      if ('needsStaff' in child) return { needsStaff: 'The parent has their own record here. Please add the child and book for them' };
      return child.isMinor ? askGuardian(input, pending.doctorId) : { next: { intent: 'book', doctorId: pending.doctorId } };
    }
    if (understanding.intent === 'prepare') {
      const words = wordsIn(input.text);
      const entries = await tools.use('lookupKnowledge', { kinds: ['preparation'] });
      const entry = bestMatches(entries, words)[0] ?? (words.has('fasting') || words.has('khali') ? undefined : entries.find((item) => /first visit/i.test(item.title)));
      return entry && quote(entry);
    }
    if (!understanding.forChild) return undefined;
    const doctorId = understanding.doctorId ?? doctors.find((doctor) => doctor.speciality === (understanding.speciality ?? 'Paediatrics'))?.id;
    return { reply: wording.askChild[language](), pending: { kind: 'child_details', doctorId, expiresAt: inMs(now, CHILD_DETAILS_VALID_MS) } };
  },
};
