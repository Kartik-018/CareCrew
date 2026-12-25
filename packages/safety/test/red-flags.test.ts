import { describe, expect, it } from 'vitest';
import { screenMessage } from '../src/index';
import { EMERGENCIES } from './emergency-messages';

const EVERYDAY = [
  'Hi',
  'Kal shaam skin doctor ka appointment chahiye',
  'Book a dermatologist tomorrow evening',
  'chest x-ray ka rate kya hai',
  'Is the chest specialist available on Monday?',
  'heart specialist kab baithte hain',
  'blood test ke liye khali pet aana hai kya?',
  'khoon ki jaanch kitne ki hai',
  'meri blood report ready hai kya',
  'Appointment cancel karna hai',
  'Can I reschedule to next Monday 5 pm',
  'my saas ka appointment book karna hai',
  'Do you do pregnancy tests? What is the fee',
  'gynaecologist se milna hai, pregnancy checkup',
  'newborn vaccination ka schedule bhej do',
  'baby ka vaccination kab hai',
  'STOP',
  'UPI se payment kar sakte hain?',
  'The staff was rude and I waited an hour',
  'Clinic kitne baje band hota hai',
  'मुझे कल शाम का अपॉइंटमेंट चाहिए',
  'खून की जांच कितने की है',
  'मेरी रिपोर्ट तैयार है क्या',
  'is my sugar 180 normal?',
];

/** Clearly in the past and settled: no emergency reply, but staff get a gentle alert. */
const SETTLED_PAST = [
  'chest pain last year, now fine',
  'I had chest pain two years ago but I am fine now',
  'pichle saal seene me dard hua tha ab theek hoon',
  'she fainted last month, she is ok now',
  'पिछले साल सीने में दर्द था अब ठीक हूं',
];

/** Looks like the past or a denial, but could be happening now, so it stays an emergency. */
const UNSURE = [
  'chest pain last year and again today',
  'had chest pain yesterday',
  'pichle saal bhi seene me dard tha, aaj phir ho raha hai',
  'fever is fine now but chest pain is there',
  'chest pain last year, now it is not fine',
  'I wanted to kill myself last year, now fine',
];

describe('screenMessage', () => {
  for (const [category, messages] of Object.entries(EMERGENCIES)) {
    it.each(messages)(`${category}: "%s"`, (message) => {
      const result = screenMessage(message);
      expect(result.level).toBe('emergency');
      expect(result.categories).toContain(category);
    });
  }

  it.each(EVERYDAY)('no alert: "%s"', (message) => {
    expect(screenMessage(message)).toEqual({ level: 'none', categories: [] });
  });

  it.each(SETTLED_PAST)('gentle staff alert: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('gentle');
  });

  it.each(UNSURE)('unsure, so emergency: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('emergency');
  });

  it.each([
    'CHEST PAIN!!!',
    'chesttt painnn',
    'chest\npain',
    'chest-pain',
    'ch\u200Best pain',
    'seeeene  mein   daaard',
    '😰 saans nahi aa rahi 😰',
  ])('is not fooled by typing style: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('emergency');
  });

  it('finds an emergency hidden inside a booking request', () => {
    const message = 'Hello ji, kal shaam 5 baje ka appointment chahiye tha, waise papa ko subah se seene me dard hai, fees kitni hai?';
    expect(screenMessage(message)).toMatchObject({ level: 'emergency', categories: ['chest_pain'] });
  });

  it('reports every category it finds', () => {
    const { categories } = screenMessage('chest pain and cannot breathe');
    expect([...categories].sort()).toEqual(['breathing', 'chest_pain']);
  });

  it('handles empty and very long messages quickly', () => {
    expect(screenMessage('').level).toBe('none');
    const started = performance.now();
    expect(screenMessage(`${'seene me kuch '.repeat(5_000)} chest pain`).level).toBe('emergency');
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
