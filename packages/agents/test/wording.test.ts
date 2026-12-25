import { describe, expect, it } from 'vitest';
import { fromIst } from '@carecrew/core';
import { checkOutgoing } from '@carecrew/safety';
import { detectLanguage, formatRupees, formatTime, templateBody, templateProblem, TEMPLATES, templateText, wording, type TemplateName } from '../src/index';

const now = fromIst(2026, 12, 25, 18);
const unverified = { now, lastInboundAt: now, optedOut: false, careConsent: true, marketingConsent: false, isMinor: false, guardianConsent: false, identityVerified: false };
const samples = ['Dr. Anika Rao', 'Sat, 26 Dec, 5:00 pm', '12'];

describe.each(['en', 'hi', 'hinglish'] as const)('fixed wording in %s', (language) => {
  it.each(Object.keys(wording) as (keyof typeof wording)[])('%s passes the Supervisor for a patient who is not verified', (name) => {
    const text = (wording[name][language] as (...values: string[]) => string)(...samples);
    const verdict = checkOutgoing({ text, source: 'template', purpose: 'care', format: 'free_form' }, unverified);
    expect(verdict.decision).toBe(name === 'discountDraft' ? 'needs_approval' : 'send');
  });

  it('shares a report link only with a confirmed patient', () => {
    const message = { text: wording.reportLink[language]('https://carecrew.example/r/c1.abc'), source: 'template', purpose: 'care', format: 'free_form' } as const;
    expect(checkOutgoing(message, unverified)).toMatchObject({ decision: 'block', violations: [{ policy: 'identity_not_verified' }] });
    expect(checkOutgoing(message, { ...unverified, identityVerified: true }).decision).toBe('send');
  });

  it.each(Object.keys(TEMPLATES) as TemplateName[])('template %s has the same words as the message', (name) => {
    const values = Array.from({ length: TEMPLATES[name].values }, (_, index) => `value${index}`);
    const body = templateBody(name, language);
    expect(values.reduce((text, value, index) => text.replaceAll(`{{${index + 1}}}`, value), body)).toBe(templateText(name, language, values));
    expect(templateProblem(name, body)).toBeUndefined();
  });
});

describe('new wording for a template', () => {
  it.each([
    ['Reminder: {{1}} at {{2}}.', 'values'],
    ['Reminder: {{1}} at {{2}}, token {{3}} or {{3}} is yours.', 'values'],
    ['Reminder: {{1}} at {{2}}, token {{4}} is yours.', 'values'],
    ['{{1}} expects you at {{2}}, token {{3}} is yours.', 'values'],
    ['Your visit with {{1}} is at {{2}}. Token {{3}}', 'values'],
    ['Your visit with {{1}} {{2}} has token {{3}} today.', 'values'],
    ['Reminder: {{1}} at {{2}}, token {{3}} is yours. Take a paracetamol first.', 'content'],
    ['Reminder: {{1}} at {{2}}, token {{3}} gets a discount today.', 'content'],
    [`Reminder: {{1}} at {{2}}, token {{3}} is yours. ${'Please come. '.repeat(100)}`, 'length'],
    ['Hello! Please see {{1}} at {{2}}. Token {{3}} is yours.', undefined],
  ])('%s', (body, problem) => {
    expect(templateProblem('appointment_reminder', body)).toBe(problem);
  });

  it('cannot hint at a result', () => {
    expect(templateProblem('report_ready', 'Good news from {{1}}: your report is here.')).toBe('content');
  });
});

describe('formatting', () => {
  it('shows India time and rupees', () => {
    expect(formatTime(fromIst(2026, 12, 26, 17).toISOString(), 'en')).toBe('Sat, 26 Dec, 5:00 pm');
    expect(formatRupees(60_000)).toBe('₹600');
    expect(formatRupees(12_345_650)).toBe('₹1,23,456.50');
  });

  it('answers in the language of the message', () => {
    expect(detectLanguage('मुझे मिलना है', 'en')).toBe('hi');
    expect(detectLanguage('kal ka appointment', 'en')).toBe('hinglish');
    expect(detectLanguage('I need an appointment', 'hi')).toBe('en');
    expect(detectLanguage('2', 'hi')).toBe('hi');
    expect(detectLanguage('Asha Demo, 14-05-2018', 'hinglish')).toBe('hinglish');
    expect(detectLanguage('payment link bhejo', 'en')).toBe('hinglish');
    expect(detectLanguage('What do you charge', 'hinglish')).toBe('en');
  });
});
