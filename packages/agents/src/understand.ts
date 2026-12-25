import { fromIst, istDayAt, toIst, type Doctor } from '@carecrew/core';
import { Concept, tokenize } from '@carecrew/safety';

export const INTENTS = [
  'stop',
  'waitlist',
  'cancel',
  'reschedule',
  'discount',
  'report',
  'reminder',
  'claim',
  'payment',
  'book',
  'fees',
  'insurance',
  'location',
  'timings',
  'services',
  'yes',
  'no',
  'thanks',
  'greeting',
] as const;
export type Intent = (typeof INTENTS)[number];

export interface Understanding {
  intent?: Intent;
  doctorId?: string;
  speciality?: string;
  /** The time range the patient asked for. */
  window?: { from: Date; until: Date; exact: boolean };
  /** The patient is booking for their own child. */
  forChild?: boolean;
  /** A bare number, such as a choice from a list or a rating. */
  choice?: number;
}

const c = (...phrases: string[]) => new Concept(...phrases);

/** Checked in this order, so "cancel my booking" is a cancellation and not a booking. */
const intents: readonly (readonly [Intent, Concept])[] = [
  ['stop', c('stop|unsubscribe', 'message|messages mat|band', 'स्टॉप', 'मैसेज मत|बंद')],
  ['waitlist', c('waitlist|waitinglist', 'waiting|wait list', 'वेटलिस्ट')],
  ['cancel', c('cancel*|radd', 'nahi|nhi aa|aaunga|aaungi|paunga|paungi', 'cant|cannot come|make', 'कैंसिल|रद्द')],
  ['reschedule', c('reschedul*|postpone|prepone', 'time|date|appointment|slot badal*|change|shift', 'change|shift appointment|time|slot|date', 'ki jagah', 'समय बदल*', 'रीशेड्यूल')],
  ['discount', c('discount*|concession|waive*|waiver|refund*|chhoot', 'fees|fee|bill|kuch kam', 'छूट')],
  ['report', c('report*|result|results|रिपोर्ट')],
  ['reminder', c('reminder|reminders|रिमाइंडर')],
  ['claim', c('claim|क्लेम')],
  ['payment', c('payment*|pay|paid|upi|gpay|paytm|bill|invoice|receipt|due|dues|bakaya|भुगतान|पेमेंट|बिल')],
  ['fees', c('fee|fees|charge|charges|price|prices|rate|rates|cost|kharcha|फीस|रेट|कीमत|खर्चा')],
  ['insurance', c('insurance|cashless|tpa|mediclaim|बीमा|इंश्योरेंस')],
  ['location', c('address|location|map|maps|directions|parking|kahan|kidhar|पता|कहां')],
  ['book', c('book|booking|appointment*|apointment*|appoint|slot|slots|milna|milne|dikhana|dikhane|consult', 'see dr|doctor|the|a', 'time chahiye|do|de', 'अपॉइंटमेंट|बुक|मिलना|दिखाना')],
  ['timings', c('timing|timings|open|closed|close|khula|khulta|khuli|available|baithte|baithti|sunday|hours', 'kitne|kab baje|tak|aate|aati', 'बैठते|खुला|समय', 'कितने बजे')],
  ['services', c('service|services|test|tests|checkup|xray|ultrasound|ecg|package|packages|vaccination|vaccine|टेस्ट|जांच')],
  ['yes', c('yes|haan|han|haa|ji|ok|okay|confirm|theek|thik|sure|done|हां|जी|ठीक')],
  ['no', c('no|nahi|nahin|nhi|na|नहीं')],
  ['thanks', c('thanks|thank|shukriya|dhanyavad|धन्यवाद|शुक्रिया')],
  ['greeting', c('hi|hello|hey|namaste|namaskar|start|नमस्ते', 'good morning|afternoon|evening')],
];

const ownChild = c(
  'beta|beti|bete|son|daughter|baby ke|ki|ka liye|appointment|booking',
  'bachcha|bachche|bacche|bachchi ke|ki|ka liye|appointment|booking',
  'my son|daughter|child|kid|baby|boy|girl',
  'mere|mera|meri|apne|apni bete|beta|beti|baby',
  'mere|mera|meri|apne|apni bachche|bacche|bachcha|bachchi',
  'बेटे|बेटी|बच्चे|बच्ची के|की|का लिए|अपॉइंटमेंट',
  'मेरे|मेरी|अपने|अपनी बेटे|बेटी|बच्चे|बच्ची',
);

export const SPECIALITIES = [
  'Dermatology',
  'Paediatrics',
  'Gynaecology',
  'Cardiology',
  'Orthopaedics',
  'Dentistry',
  'ENT',
  'Ophthalmology',
  'General Medicine',
] as const;

const specialities: readonly (readonly [(typeof SPECIALITIES)[number], Concept])[] = [
  ['Dermatology', c('dermat*|skin|twacha|चर्म|त्वचा|स्किन')],
  ['Paediatrics', c('paediatric*|pediatric*|child|bachcho|bachchon|बच्चों', 'baby|bachche ke|ka doctor')],
  ['Gynaecology', c('gynae*|gyne*|gyno*|obstetric*|स्त्री')],
  ['Cardiology', c('cardio*|heart|dil|हार्ट|दिल')],
  ['Orthopaedics', c('ortho*|bone|bones|haddi|joint|हड्डी')],
  ['Dentistry', c('dental|dentist|dant|daant|teeth|दांत|डेंटिस्ट')],
  ['ENT', c('ent', 'naak kaan gala')],
  ['Ophthalmology', c('ophthal*|eye|eyes|aankh|आंख')],
  ['General Medicine', c('physician', 'general doctor|medicine', 'mbbs|md doctor')],
];

const weekdays = [
  c('sunday|sun|ravivar|itvaar|itwar|रविवार'),
  c('monday|mon|somvar|somwar|सोमवार'),
  c('tuesday|tue|mangalvar|mangalwar|mangal|मंगलवार'),
  c('wednesday|wed|budhvar|budhwar|budh|बुधवार'),
  c('thursday|thu|guruvar|guruwar|veervar|गुरुवार'),
  c('friday|fri|shukravar|shukrawar|शुक्रवार'),
  c('saturday|sat|shanivar|shaniwar|शनिवार'),
];
const months = [
  c('jan|january|जनवरी'), c('feb|february|फरवरी'), c('mar|march|मार्च'), c('apr|april|अप्रैल'), c('may|मई'), c('jun|june|जून'),
  c('jul|july|जुलाई'), c('aug|august|अगस्त'), c('sep|sept|september|सितंबर'), c('oct|october|अक्टूबर'), c('nov|november|नवंबर'), c('dec|december|दिसंबर'),
];

const dayParts: readonly (readonly [Concept, number, number])[] = [
  [c('morning|subah|savere|सुबह'), 6, 12],
  [c('afternoon|dopahar|दोपहर'), 12, 16],
  [c('evening|shaam|sham|शाम'), 16, 21],
  [c('night|raat|रात'), 19, 23],
];
const dayWords: readonly (readonly [Concept, number])[] = [
  [c('parso|parson|परसों', 'day after tomorrow'), 2],
  [c('tomorrow|tmrw|tmr|kal|कल'), 1],
  [c('today|aaj|आज', 'abhi'), 0],
];

const has = (concept: Concept, tokens: readonly string[]) => concept.isIn(tokens);

/** Days from today, or undefined when no day is mentioned. */
function findDay(text: string, tokens: readonly string[], now: Date): number | undefined {
  const today = toIst(now);
  const daysUntil = (year: number, month: number, day: number) =>
    Math.round((fromIst(year, month, day).getTime() - istDayAt(now, 0).getTime()) / 86_400_000);
  const futureDate = (month: number, day: number) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
    const thisYear = daysUntil(today.year, month, day);
    return thisYear >= 0 ? thisYear : daysUntil(today.year + 1, month, day);
  };

  const numeric = /(?<!\d)(\d{1,2})[/-](\d{1,2})(?:[/-]\d{2,4})?(?!\d)/.exec(text);
  if (numeric) return futureDate(Number(numeric[2]), Number(numeric[1]));
  for (const [index, month] of months.entries()) {
    const at = month.find(tokens)[0]?.start;
    if (at === undefined) continue;
    const beside = [tokens[at - 1], tokens[at + 1]].map((token) => /^(\d{1,2})(st|nd|rd|th)?$/.exec(token ?? '')?.[1]).find((value) => value !== undefined);
    if (beside !== undefined) return futureDate(index + 1, Number(beside));
  }
  const inDays = /(?:in (\d{1,2}) days?|(\d{1,2}) din (?:baad|bad))/.exec(tokens.join(' '));
  if (inDays) return Number(inDays[1] ?? inDays[2]);
  const word = dayWords.find(([concept]) => has(concept, tokens));
  if (word) return word[1];
  const weekday = weekdays.findIndex((concept) => has(concept, tokens));
  // "Monday" on a Monday means next week, because today would be called "today".
  return weekday === -1 ? undefined : (weekday - today.weekday + 7) % 7 || 7;
}

/** Hour and minute in 24-hour time. Without "am", "pm" or a part of the day, clinic hours decide. */
function findTime(text: string, part: readonly [Concept, number, number] | undefined): { hour: number; minute: number } | undefined {
  const lower = text.toLowerCase().replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const match =
    /(?<![\d/-])(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|baje|bje|बजे|o'?clock)/.exec(lower) ??
    /(?<![\d/-])(\d{1,2}):(\d{2})(?!\d)/.exec(lower);
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour > 23 || minute > 59) return undefined;
  const suffix = match[3]?.replace(/\./g, '');
  if (hour <= 12) {
    const isAfternoon = suffix === 'pm' || (suffix !== 'am' && (part ? part[1] >= 12 : hour < 8 || hour === 12));
    hour = (hour % 12) + (isAfternoon ? 12 : 0);
  }
  return { hour, minute };
}

function findWindow(text: string, tokens: readonly string[], now: Date): Understanding['window'] {
  const day = findDay(text, tokens, now);
  const part = dayParts.find(([concept]) => has(concept, tokens));
  const time = findTime(text, part);
  if (day === undefined && !part && !time) return undefined;
  const offset = day ?? 0;
  if (time) {
    const from = istDayAt(now, offset, time.hour, time.minute);
    // "5 baje" after 5 pm, with no day given, means tomorrow.
    const start = day === undefined && from <= now ? istDayAt(now, 1, time.hour, time.minute) : from;
    return { from: start, until: istDayAt(start, 1), exact: true };
  }
  const until = part ? istDayAt(now, offset, part[2]) : istDayAt(now, offset + 1);
  const shift = day === undefined && until <= now ? 1 : 0;
  return { from: istDayAt(now, offset + shift, part?.[1] ?? 0), until: istDayAt(until, shift, part?.[2] ?? 0), exact: false };
}

/** Works out what a patient is asking for, using rules only. */
export function understand(text: string, now: Date, doctors: readonly Doctor[]): Understanding {
  const tokens = tokenize(text);
  const doctor = doctors.find((item) => tokenize(item.name).some((word) => word.length > 2 && tokens.includes(word)));
  const speciality = doctor?.speciality ?? specialities.find(([, concept]) => has(concept, tokens))?.[0];
  const window = findWindow(text, tokens, now);
  const intent = intents.find(([, concept]) => has(concept, tokens))?.[0];
  const choice = tokens.length === 1 && /^\d{1,2}$/.test(tokens[0] ?? '') ? Number(tokens[0]) : undefined;
  return { intent: intent ?? (speciality ? 'book' : undefined), doctorId: doctor?.id, speciality, window, choice, forChild: has(ownChild, tokens) || undefined };
}
