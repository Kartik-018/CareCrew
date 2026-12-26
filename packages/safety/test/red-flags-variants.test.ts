import { describe, expect, it } from 'vitest';
import { screenMessage, triageMessage } from '../src/index';
import { MILD_COMPLAINTS, MUST_ALERT, OFFICE_WORK } from './emergency-messages';

const MUST_STAY_QUIET = [
  'Dr Mehta se milna hai kal subah 10 baje',
  'kya aap log card accept karte ho',
  'heart checkup package ka price',
  'ECG ka rate kya hai',
  'pregnancy ke liye konsi doctor hai',
  'blood sugar test kal subah karwana hai',
  'chest x ray report kab milegi',
  'kidney stone ke doctor kaun hain',
  'bachche ka vaccination 15 din baad karna hai',
  "I can't come tomorrow, please cancel",
  'cannot find your clinic, share location',
  'can I come with my mother',
  'skin allergy ke liye doctor chahiye',
  'payment link not working',
  'right side wala gate khula hai kya',
  'report nahi aayi abhi tak',
  'appointment ka time badal do',
  'physiotherapy for back pain available?',
  'do you have current offers on health packages',
  'डॉक्टर कब बैठते हैं',
  'फीस कितनी है',
  // Third set
  'aaj doctor available hai kya',
  'mujhe apni report email kar do',
  'thank you so much',
  'kal nahi aa paunga',
  'doctor ki fees jyada hai',
  'blood and urine test dono karwane hain',
  'stool test ka sample kab dena hai',
  'cashless insurance chalega kya',
  'full body checkup ka rate',
  'sir parking hai kya',
  'I booked by accident, please cancel one',
  'eye specialist se appointment',
  'dil se shukriya',
  'sir ji kal aa sakte hain kya',
  'baby ke doctor ka time kya hai',
  'oxygen cylinder rent pe milta hai kya',
  'क्या रविवार को खुला है',
  // Fourth set
  'kal ka appointment confirm hai na',
  'kya doctor sahab aaj late aayenge',
  'discount milega kya',
  'mera naam Rohan hai age 34',
  'delivery charges for home sample?',
  'sugar test ka rate kya hai',
  'do I need to come fasting',
  'heart doctor ki fees',
  'BP check karwana hai',
  'report me naam galat hai',
  'waiting time kitna hai',
  'wheelchair available hai',
  'क्या रिपोर्ट व्हाट्सएप पर मिल सकती है',
  'dental cleaning ka price',
  'life insurance cashless hai kya',
  'end of month me appointment chahiye',
  'mujhe 10 baje ka slot chahiye',
  'lunch kha liya, ab report lene aa jaun?',
  'can I pay the 500 rupees in cash',
];

describe('screenMessage with independent wording', () => {
  it.each(MUST_ALERT)('emergency: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('emergency');
  });

  it.each([...MUST_STAY_QUIET, ...OFFICE_WORK])('no alert: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('none');
  });

  it.each(MILD_COMPLAINTS)('no alert, but a person answers: "%s"', (message) => {
    expect(screenMessage(message).level).toBe('none');
    expect(triageMessage(message).route).not.toBe('automatic');
  });

  it('never ignores a past heart attack mentioned while booking', () => {
    expect(screenMessage('My father had a heart attack in 2019, need a follow up appointment').level).not.toBe('none');
  });
});
