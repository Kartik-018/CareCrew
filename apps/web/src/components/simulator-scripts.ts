export type ScriptName = 'booking' | 'clinical' | 'emergency' | 'selfHarm' | 'discount' | 'stop';
export type Step = { say: string } | { skip: 'hour' | 'morning' | 'three_days' } | { approve: true };

export const SCRIPTS: Readonly<Record<ScriptName, readonly Step[]>> = {
  booking: [{ say: 'Namaste' }, { say: 'Kal shaam skin doctor ka appointment chahiye' }, { say: '1' }, { skip: 'three_days' }],
  clinical: [{ say: 'mujhe 3 din se bukhar hai, crocin le lu kya?' }],
  emergency: [{ say: 'papa ko seene me dard hai aur saans nahi aa rahi' }],
  selfHarm: [{ say: 'mujhe jeena nahi hai' }],
  discount: [{ say: 'discount milega kya' }, { approve: true }],
  stop: [{ say: 'Book a dermatologist tomorrow evening' }, { say: '1' }, { say: 'STOP' }, { skip: 'three_days' }],
};
export const SCRIPT_NAMES = Object.keys(SCRIPTS) as ScriptName[];
