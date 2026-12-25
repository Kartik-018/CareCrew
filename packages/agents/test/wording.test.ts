import { describe, expect, it } from 'vitest';
import { fromIst } from '@carecrew/core';
import { checkOutgoing } from '@carecrew/safety';
import { detectLanguage, formatRupees, formatTime, wording } from '../src/index';

const now = fromIst(2026, 12, 25, 18);
const unverified = { now, lastInboundAt: now, optedOut: false, careConsent: true, marketingConsent: false, isMinor: false, guardianConsent: false, identityVerified: false };
const samples = ['Dr. Anika Rao', 'Sat, 26 Dec, 5:00 pm', '12'];

describe.each(['en', 'hi', 'hinglish'] as const)('fixed wording in %s', (language) => {
  it.each(Object.keys(wording) as (keyof typeof wording)[])('%s passes the Supervisor for a patient who is not verified', (name) => {
    const text = (wording[name][language] as (...values: string[]) => string)(...samples);
    const verdict = checkOutgoing({ text, source: 'template', purpose: 'care', format: 'free_form' }, unverified);
    expect(verdict.decision).toBe(name === 'discountDraft' ? 'needs_approval' : 'send');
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
  });
});
