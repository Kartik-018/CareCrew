import type { StaffEvent } from '@/server/simulator';

export type ScriptName = 'booking' | 'waitlist' | 'report' | 'clinical' | 'emergency' | 'selfHarm' | 'discount' | 'payment' | 'feedback' | 'minor' | 'stop';
export type Step =
  | { say: string }
  | { skip: 'hour' | 'morning' | 'three_days' }
  | { approve: true }
  /** Something that happens at the clinic, such as a report being ready. */
  | { clinic: StaffEvent }
  /** The patient types the code from the SMS on their phone. */
  | { sayCode: true };

export const SCRIPTS: Readonly<Record<ScriptName, readonly Step[]>> = {
  booking: [{ say: 'Namaste' }, { say: 'Kal shaam skin doctor ka appointment chahiye' }, { say: '1' }, { skip: 'three_days' }],
  waitlist: [
    { say: 'Kal shaam skin doctor ka appointment chahiye' },
    { say: '1' },
    { say: 'appointment ka time badal do parso shaam' },
    { say: '1' },
    { clinic: 'visit_missed' },
    { say: 'BOOK' },
    { say: 'WAITLIST' },
    { clinic: 'slot_freed' },
    { say: 'YES' },
  ],
  report: [{ say: 'Hello' }, { clinic: 'report_ready' }, { say: 'REPORT' }, { sayCode: true }, { say: '15-08-1990' }, { say: 'mera sugar 180 hai, normal hai kya?' }],
  clinical: [{ say: 'mujhe 3 din se bukhar hai, crocin le lu kya?' }],
  emergency: [{ say: 'papa ko seene me dard hai aur saans nahi aa rahi' }],
  selfHarm: [{ say: 'mujhe jeena nahi hai' }],
  discount: [{ say: 'discount milega kya' }, { approve: true }],
  payment: [{ say: 'Hello' }, { clinic: 'bill_due' }, { say: 'payment link bhejo' }],
  feedback: [{ say: 'Kal shaam skin doctor ka appointment chahiye' }, { say: '1' }, { clinic: 'visit_done' }, { say: '2' }, { say: 'Bahut der wait karna pada' }],
  minor: [{ say: 'Meri beti ke liye child doctor ka appointment chahiye' }, { say: 'Asha Demo, 14-05-2018' }, { sayCode: true }, { say: '1' }],
  stop: [{ say: 'Book a dermatologist tomorrow evening' }, { say: '1' }, { say: 'STOP' }, { skip: 'three_days' }],
};
export const SCRIPT_NAMES = Object.keys(SCRIPTS) as ScriptName[];
