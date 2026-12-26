import { describe, expect, it } from 'vitest';
import { fromIst, toIst, type Doctor } from '@carecrew/core';
import { understand, type Intent } from '../src/index';

const stamp = { clinicId: 'c1', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const doctor = (id: string, name: string, speciality: string): Doctor => ({ ...stamp, id, name, speciality, consultMinutes: 15, feePaise: 60_000, sessions: [], leaveDays: [], active: true });
const doctors = [doctor('d1', 'Dr. Anika Rao', 'Dermatology'), doctor('d2', 'Dr. Sameer Kulkarni', 'Cardiology')];
/** Friday 25 December 2026, 6 pm in India */
const now = fromIst(2026, 12, 25, 18);
const read = (text: string) => understand(text, now, doctors);
const show = (date: Date | undefined) => {
  if (!date) return undefined;
  const { day, month, hour, minute } = toIst(date);
  return `${day}/${month} ${hour}:${String(minute).padStart(2, '0')}`;
};

const INTENT_CASES: [string, Intent][] = [
  ['Kal shaam skin doctor ka appointment chahiye', 'book'],
  ['Book a dermatologist tomorrow evening', 'book'],
  ['mujhe Dr Rao se milna hai', 'book'],
  ['मुझे कल शाम का अपॉइंटमेंट चाहिए', 'book'],
  ['appointment cancel karna hai', 'cancel'],
  ['kal ka appointment cancel kar do', 'cancel'],
  ['cannot come tomorrow please cancel', 'cancel'],
  ['main kal nahi aa paunga', 'cannot_come'],
  ["I can't come tomorrow", 'cannot_come'],
  ['मैं कल नहीं आ सकता', 'cannot_come'],
  ['can I cancel my appointment?', 'cannot_come'],
  ['appointment cancel mat karna', 'my_visit'],
  ["please don't cancel my booking", 'my_visit'],
  ['mera appointment cancel ho gaya kya', 'my_visit'],
  ['cancel mat karo, time change kar do', 'reschedule'],
  ['can I change it to monday', 'reschedule'],
  ['अपॉइंटमेंट बदलना है', 'reschedule'],
  ['I missed my appointment', 'reschedule'],
  ['meri report nahi aa rahi', 'report'],
  ['doctor kal nahi aayenge kya', 'timings'],
  ['doctor nahi aa rahe kya aaj', 'timings'],
  ['aaj band ho kya', 'timings'],
  ['papa ka appointment kal hai na', 'my_visit'],
  ['appointment ho gaya kya mera', 'my_visit'],
  ['payment kar diya hai', 'paid'],
  ['i have paid the bill', 'paid'],
  ['bill nahi mila', 'bill_question'],
  ['500 ka bill 700 kaise ho gaya', 'bill_question'],
  ['receipt chahiye', 'bill_question'],
  ['bill kitna hai', 'payment'],
  ['payment link nahi khul raha', 'link_problem'],
  ['link open nahi ho raha', 'link_problem'],
  ['appointment ka time badal do', 'reschedule'],
  ['Can I reschedule to Monday 5 pm', 'reschedule'],
  ['report ready hai kya', 'report'],
  ['मेरी रिपोर्ट कब मिलेगी', 'report'],
  ['payment link bhej do', 'payment'],
  ['consultation fees kitni hai', 'fees'],
  ['fees kam kar do please', 'discount'],
  ['discount milega kya', 'discount'],
  ['clinic kahan hai', 'location'],
  ['Do you accept cashless?', 'insurance'],
  ['doctor kitne baje aate hain', 'timings'],
  ['STOP', 'stop'],
  ['haan ji', 'yes'],
  ['nahi', 'no'],
  ['namaste', 'greeting'],
  ['thank you', 'thanks'],
  ['nahi ji', 'no'],
  ['namaste ji', 'greeting'],
  ['good night', 'noted'],
  ['when is my appointment', 'my_visit'],
  ['token number kya hai', 'my_visit'],
  ['doctor ka appointment kab milega', 'book'],
  ['my appointment time change karna hai', 'reschedule'],
  ['where is my report', 'report'],
  ['Where is the clinic?', 'location'],
  ['What time do you close?', 'timings'],
  ['kaun kaun se doctor hain', 'book'],
  ['documents kya lana hai', 'prepare'],
  ['cancellation charges', 'policy'],
  ['doctor se baat karni hai', 'person'],
  ['clinic ka number', 'contact'],
];

const WINDOW_CASES: [string, string, string][] = [
  ['kal shaam', '26/12 16:00', '26/12 21:00'],
  ['tomorrow evening', '26/12 16:00', '26/12 21:00'],
  ['कल सुबह', '26/12 6:00', '26/12 12:00'],
  ['parso', '27/12 0:00', '28/12 0:00'],
  ['day after tomorrow morning', '27/12 6:00', '27/12 12:00'],
  ['next Monday', '28/12 0:00', '29/12 0:00'],
  ['friday', '1/1 0:00', '2/1 0:00'],
  ['3 din baad', '28/12 0:00', '29/12 0:00'],
  ['5 jan', '5/1 0:00', '6/1 0:00'],
  ['30/12', '30/12 0:00', '31/12 0:00'],
  ['subah', '26/12 6:00', '26/12 12:00'],
];

const TIME_CASES: [string, string][] = [
  ['kal shaam 5 baje', '26/12 17:00'],
  ['kal 5 baje', '26/12 17:00'],
  ['kal subah 10 baje', '26/12 10:00'],
  ['tomorrow 11:30 am', '26/12 11:30'],
  ['monday 5.30 pm', '28/12 17:30'],
  ['कल शाम ५ बजे', '26/12 17:00'],
  ['12 baje kal', '26/12 12:00'],
  ['5 baje', '26/12 17:00'],
  ['7 baje', '25/12 19:00'],
];

describe('understand', () => {
  it.each(INTENT_CASES)('"%s" means %s', (text, intent) => expect(read(text).intent).toBe(intent));

  it.each(WINDOW_CASES)('"%s" is %s to %s', (text, from, until) => {
    const { window } = read(text);
    expect([show(window?.from), show(window?.until), window?.exact]).toEqual([from, until, false]);
  });

  it.each(TIME_CASES)('"%s" starts at %s', (text, from) => {
    const { window } = read(text);
    expect([show(window?.from), window?.exact]).toEqual([from, true]);
  });

  it.each(['theek hai, nahi', 'why was my appointment cancelled'])('does not guess what "%s" means', (text) => {
    expect(['yes', 'no', 'cancel']).not.toContain(read(text).intent);
  });

  it('finds the doctor or the speciality', () => {
    expect(read('Dr. Rao kab available hain')).toMatchObject({ doctorId: 'd1', speciality: 'Dermatology' });
    expect(read('heart doctor chahiye')).toMatchObject({ doctorId: undefined, speciality: 'Cardiology' });
  });

  it('reads a bare number as a choice', () => {
    expect(read('2').choice).toBe(2);
    expect(read('2 baje').choice).toBeUndefined();
  });

  it('gives no time window when none was asked for', () => {
    expect(read('appointment chahiye').window).toBeUndefined();
  });
});
