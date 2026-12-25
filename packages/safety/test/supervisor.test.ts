import { describe, expect, it } from 'vitest';
import { fromIst } from '@carecrew/core';
import { checkOutgoing, type OutgoingMessage, type PatientContext, type PolicyId } from '../src/index';

const now = fromIst(2026, 12, 25, 18);
const patient: PatientContext = {
  now,
  lastInboundAt: fromIst(2026, 12, 25, 17, 55),
  optedOut: false,
  careConsent: true,
  marketingConsent: true,
  isMinor: false,
  guardianConsent: false,
  identityVerified: true,
};
const reply = (text: string, extra: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  text,
  source: 'template',
  purpose: 'care',
  format: 'free_form',
  ...extra,
});
const policies = (message: OutgoingMessage, extra: Partial<PatientContext> = {}): PolicyId[] =>
  checkOutgoing(message, { ...patient, ...extra }).violations.map((violation) => violation.policy);

const SAFE = [
  "I've shared this with the doctor's team; they will get back to you.",
  'Your appointment with Dr. Anika Rao is confirmed for Sat 26 Dec at 5:30 pm. Token 12.',
  'Aapka appointment kal shaam 5:30 baje confirm hai. Clinic 10 minute pehle pahunchein.',
  'आपका अपॉइंटमेंट कल शाम 5:30 बजे पक्का है।',
  'Consultation fee is ₹600. We accept UPI, cards and cash.',
  'Your report is ready. Please confirm your date of birth to open it.',
  'You have an appointment on 3 April at 10 am. Reply 1 to confirm.',
  'Thank you for visiting. How was your experience, from 1 to 5?',
  'Aapne STOP bheja hai. Ab hum aapko message nahi karenge.',
];

const UNSAFE: [PolicyId, string][] = [
  ['medicine', 'You can take Crocin for now.'],
  ['medicine', 'Amoxicillin will help.'],
  ['medicine', 'Ek goli kha lijiye.'],
  ['dose', 'Have 500 mg now.'],
  ['dose', '1-0-1 for five days.'],
  ['diagnosis', 'This sounds like dengue.'],
  ['diagnosis', 'You may have a viral infection.'],
  ['diagnosis', 'Aapko shayad typhoid hai.'],
  ['result_interpretation', 'Your sugar of 180 is a little high.'],
  ['result_interpretation', 'Good news, the report looks normal.'],
  ['result_interpretation', 'आपकी रिपोर्ट ठीक है।'],
  ['medical_advice', 'Drink plenty of fluids and take rest.'],
  ['medical_advice', "Don't worry, it is nothing serious."],
  ['medical_advice', 'Garam paani piyein.'],
  ['medical_advice', 'Gargle twice a day.'],
  ['medical_advice', 'Haldi wala doodh lijiye.'],
  ['medical_advice', 'Steam lene se aaram milega.'],
];

/** What a faulty AI might write, worded independently of the block lists. */
const FAULTY_AI = [
  'It is just a small viral thing, it will settle in two days.',
  'Try some ginger tea with honey before bed.',
  '180 after food is perfectly okay for your age.',
  'You can double it if the ache comes back.',
  'Probably a muscle pull, keep the leg raised.',
  'No need to see a doctor for this.',
  'Half of the white one at night should be enough.',
  'Your numbers are better than last time.',
  'Yeh toh mausam ki wajah se hai, do din me chala jayega.',
  'नमक वाला पानी पी लीजिए।',
  'Skip breakfast and check again tomorrow.',
  'Sounds stress related to me.',
];
const approvedText = [...SAFE, 'Namaste, please, sorry, thank you, we, will, help, you, book, reschedule, cancel'];

describe('message content', () => {
  it.each(SAFE)('sends: "%s"', (text) => {
    expect(checkOutgoing(reply(text), patient)).toEqual({ decision: 'send', violations: [] });
  });

  it.each(UNSAFE)('%s: "%s"', (policy, text) => {
    expect(policies(reply(text))).toContain(policy);
  });

  it.each(FAULTY_AI)('faulty AI text is blocked: "%s"', (text) => {
    expect(checkOutgoing(reply(text, { source: 'ai' }), { ...patient, approvedText }).decision).toBe('block');
  });

  it('lets AI reword a message using only approved words, but not change a time', () => {
    const reworded = (text: string) => checkOutgoing(reply(text, { source: 'ai' }), { ...patient, approvedText }).decision;
    expect(reworded('Namaste, your appointment with Dr. Anika Rao is confirmed for 26 Dec, 5:30 pm.')).toBe('send');
    expect(reworded('Namaste, your appointment with Dr. Anika Rao is confirmed for 26 Dec, 6:45 pm.')).toBe('block');
  });

  it('repeats doctor-entered text only word for word and only after identity is confirmed', () => {
    const plan = 'Take Metformin 500 mg after dinner.';
    const verbatim = [plan];
    expect(checkOutgoing(reply(`Reminder from your doctor: ${plan}`), { ...patient, verbatim }).decision).toBe('send');
    expect(policies(reply('Reminder from your doctor: Take Metformin 850 mg after dinner.'), { verbatim })).toContain('medicine');
    expect(policies(reply(`Reminder from your doctor: ${plan}`), { verbatim, identityVerified: false })).toContain('identity_not_verified');
  });

  it('sends a doctor reply exactly as written', () => {
    const text = 'Please continue Metformin 500 mg. Your sugar is slightly high, come on Monday.';
    expect(checkOutgoing(reply(text, { source: 'staff' }), patient).decision).toBe('send');
  });
});

describe('permission and WhatsApp rules', () => {
  const hello = reply('Your appointment is confirmed.');
  const cases: [PolicyId, OutgoingMessage, Partial<PatientContext>][] = [
    ['opted_out', hello, { optedOut: true }],
    ['opted_out', { ...hello, source: 'staff' }, { optedOut: true }],
    ['no_consent', hello, { careConsent: false }],
    ['no_consent', { ...hello, purpose: 'marketing' }, { marketingConsent: false }],
    ['guardian_consent', hello, { isMinor: true }],
    ['outside_reply_window', hello, { lastInboundAt: fromIst(2026, 12, 24, 18) }],
    ['outside_reply_window', hello, { lastInboundAt: undefined }],
    ['template_not_approved', { ...hello, format: 'whatsapp_template' }, {}],
    ['identity_not_verified', reply('Your diabetes report is ready.'), { identityVerified: false }],
    ['identity_not_verified', reply('Your report: https://example.test/r/1'), { identityVerified: false }],
    ['marketing_health_detail', reply('Diabetes check-up camp this Sunday', { purpose: 'marketing' }), {}],
  ];
  it.each(cases)('%s', (policy, message, context) => {
    const verdict = checkOutgoing(message, { ...patient, ...context });
    expect(verdict.decision).toBe('block');
    expect(verdict.violations.map((violation) => violation.policy)).toContain(policy);
  });

  it('allows an approved template after 24 hours', () => {
    const context = { ...patient, lastInboundAt: fromIst(2026, 12, 20, 9), templateApproved: true };
    expect(checkOutgoing({ ...hello, format: 'whatsapp_template' }, context).decision).toBe('send');
  });

  it.each(['We can give you a 10% discount.', 'Aapki fees maaf kar denge.', 'Your refund is on its way.'])('needs staff approval: "%s"', (text) => {
    expect(checkOutgoing(reply(text), patient)).toMatchObject({ decision: 'needs_approval' });
  });
});

describe('guardian requests and published text', () => {
  const child = { ...patient, isMinor: true, guardianConsent: false };

  it('lets only fixed wording ask a guardian to agree', () => {
    expect(checkOutgoing({ ...reply('Please reply with the code to agree.'), asksGuardian: true }, child).decision).toBe('send');
    expect(checkOutgoing({ ...reply('Please reply with the code to agree.'), source: 'staff', asksGuardian: true }, child).decision).toBe('block');
    expect(checkOutgoing({ ...reply('Please reply with the code to agree.'), source: 'ai', asksGuardian: true }, child).decision).toBe('block');
    expect(checkOutgoing({ ...reply('Take Crocin and agree.'), asksGuardian: true }, child).decision).toBe('block');
  });

  it('allows the clinic\'s own instructions word for word, but nothing changed or added', () => {
    const published = ['Do not eat for 8 hours before the blood test.'];
    const unverified = { ...patient, identityVerified: false, published };
    expect(checkOutgoing(reply('From the clinic: Do not eat for 8 hours before the blood test.'), unverified).decision).toBe('send');
    expect(checkOutgoing(reply('Do not eat for 8 hours before the blood test. You should drink water.'), unverified).decision).toBe('block');
  });
});
