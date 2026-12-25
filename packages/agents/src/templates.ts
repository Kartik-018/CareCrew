import { checkOutgoing } from '@carecrew/safety';
import { TEMPLATES, type TemplateName } from './wording';

/** WhatsApp's limit for the text of a template. */
const MAX_LENGTH = 1_024;
const VALUE = /\{\{(\d+)\}\}/g;

export const isTemplateName = (name: string): name is TemplateName => name in TEMPLATES;

export function fillTemplate(body: string, values: readonly string[]): string {
  return body.replace(VALUE, (_, position: string) => values[Number(position) - 1] ?? '');
}

/**
 * What stops new wording from being used. WhatsApp refuses text that starts or ends with a value or puts two side by
 * side, and the Supervisor would stop medical words or offers every time the message is sent.
 */
export function templateProblem(name: TemplateName, body: string): 'values' | 'length' | 'content' | undefined {
  const text = body.trim();
  if (text.length === 0 || text.length > MAX_LENGTH) return 'length';
  const found = [...text.matchAll(VALUE)].map((match) => Number(match[1])).sort((a, b) => a - b);
  const isComplete = found.length === TEMPLATES[name].values.length && found.every((value, index) => value === index + 1);
  const hasLooseBraces = /[{}]/.test(text.replace(VALUE, ''));
  // A value counts as being at the edge when only punctuation is beyond it.
  if (!isComplete || hasLooseBraces || /^\P{L}*\{\{|\}\}\P{L}*$|\}\}\P{L}*\{\{/u.test(text)) return 'values';
  const now = new Date();
  const { decision } = checkOutgoing(
    { text: text.replace(VALUE, ' '), source: 'template', purpose: 'care', format: 'whatsapp_template' },
    { now, optedOut: false, careConsent: true, marketingConsent: false, isMinor: false, guardianConsent: false, identityVerified: true, templateApproved: true },
  );
  return decision === 'send' ? undefined : 'content';
}
