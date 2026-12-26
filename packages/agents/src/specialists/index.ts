import type { Pending } from '@carecrew/core';
import type { Understanding } from '../understand';
import { billing } from './billing';
import { feedback } from './feedback';
import { followUp } from './follow-up';
import { frontDesk } from './front-desk';
import { preVisit } from './pre-visit';
import { reports } from './reports';
import { scheduler } from './scheduler';
import type { Specialist } from './types';

export { CLINICAL_COMMENT } from './feedback';
export * from './types';
export const specialists: readonly Specialist[] = [scheduler, preVisit, reports, followUp, billing, feedback, frontDesk];

/** The agent that asked a question gets its answer. */
export function ownerOf(pending: Pending): Specialist | undefined {
  if (pending.kind === 'identity') return pending.goal === 'report' ? reports : followUp;
  return specialists.find((specialist) => specialist.asks.includes(pending.kind));
}

/** The Orchestrator's choice of agent for a request. */
export function agentFor(understanding: Understanding): Specialist | undefined {
  const { intent, forChild } = understanding;
  if (intent === 'book' && forChild) return preVisit;
  return intent && specialists.find((specialist) => specialist.intents.includes(intent));
}
