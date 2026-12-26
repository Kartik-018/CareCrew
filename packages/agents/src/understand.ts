import { fromIst, istDayAt, toIst, type Doctor, type Language } from '@carecrew/core';
import { Concept, findNear, isStopRequest, NOT, readEmoji, tokenize } from '@carecrew/safety';

export const INTENTS = [
  'stop',
  'waitlist',
  'language',
  'person',
  'policy',
  'link_problem',
  'bill_question',
  /** The patient says that a bill is already paid. */
  'paid',
  'reschedule',
  /** "I can't come tomorrow" is not yet a wish to cancel. */
  'cannot_come',
  'cancel',
  'discount',
  'prepare',
  'report',
  'my_visit',
  'contact',
  'reminder',
  'claim',
  'payment',
  'book',
  /** A test, a package or a sample collection. There is no doctor to choose, so staff agree a time. */
  'book_test',
  /** The patient would like to see a woman or a man. */
  'doctor_gender',
  'fees',
  'insurance',
  /** Which ways to pay the clinic accepts. */
  'pay_how',
  'location',
  'timings',
  'services',
  'yes',
  'no',
  'thanks',
  'greeting',
  /** "Bye", or "ok" when nothing was asked. */
  'noted',
] as const;
export type Intent = (typeof INTENTS)[number];

export interface Understanding {
  intent?: Intent;
  doctorId?: string;
  speciality?: string;
  /** The time range the patient asked for. */
  window?: { from: Date; until: Date; exact: boolean; /** Only a time was named, such as "7 pm". */ anyDay?: boolean };
  /** The patient is booking for their own child. */
  forChild?: boolean;
  /** The language the patient asked for. */
  language?: Language;
  /** A choice from a list or a rating: "2", "first one", "2 wala". */
  choice?: number;
  /** The patient would like to see more times than the ones in the list. */
  otherTimes?: boolean;
}

const c = (...phrases: string[]) => new Concept(...phrases);

/** Checked in this order, so "cancel my booking" is a cancellation and not a booking. */
const intents: readonly (readonly [Intent, Concept])[] = [
  ['stop', c('message|messages mat|band', 'मैसेज मत|बंद')],
  ['waitlist', c('waitlist|waitinglist', 'waiting|wait list', 'वेटलिस्ट')],
  ['language', c('in hindi|english|hinglish', 'hindi|english mein|me|please', 'हिंदी|अंग्रेजी में')],
  ['person', c('talk|speak to', 'baat karni|karna|karo|karwa|karwao|karao|kare|karein', 'call me', 'mujhe|hame|humein call|phone karo|kare|karein|kijiye', 'receptionist|human|representative', 'बात करनी|करना|करो|कराओ|करें')],
  ['policy', c('policy|policies|rules', 'cancel*|refund* charge|charges|fee|fees', 'cancel karne|karna par|pe', 'cancel karne|karna|karwane ka|ke|ki|mein|me charge|charges|fee|fees|paisa|paise|kitna')],
  [
    'link_problem',
    c(
      `link|links|website|site|page|app|form ${NOT}`,
      `otp|code|pdf|button ${NOT}`,
      `link|website|site|page|app|form|otp|code open|chal|khul|load|kaam|work|submit ${NOT}`,
      'link|website|site|page|app|form|code is not',
      'not working|opening|loading|submitting',
      'link|page|code expire*|expired|band|kharab|broken|dead',
      'expired link|code',
      'लिंक|फॉर्म|वेबसाइट|ओटीपी|कोड नहीं',
      'लिंक|फॉर्म|वेबसाइट काम|खुल नहीं',
    ),
  ],
  [
    'bill_question',
    c(
      'receipt*|invoice*|raseed|rasid|रसीद',
      'bill copy|pdf|missing',
      'bill ki|ka|की|का copy|pdf|print|कॉपी',
      'copy of bill|the|my',
      `bill ${NOT}`,
      'bill abhi tak',
      'overcharged',
      'extra|double|wrong|galat charge|charges|bill|payment|amount',
      'paise|paisa|amount|money|पैसे kat|cut|deducted|कट',
    ),
  ],
  [
    'paid',
    c(
      'already|have|i|humne|maine paid',
      'paid already|online|yesterday|today|it',
      'payment|pay|paise|paisa kar|de|bhej diya|diye|di|dia|chuka|chuki',
      'payment|pay ho gaya|gayi|gya|chuka',
      'payment done|completed|successful|made',
      'भुगतान|पेमेंट कर|हो दिया|गया|चुका|चुकी',
    ),
  ],
  // "Don't cancel, change the time" and "is it cancelled?" must never cancel a visit, so both come before "cancel".
  ['reschedule', c('reschedul*|postpone|prepone', 'time|date|appointment|slot badal*|change|shift', 'change|shift|move appointment|time|slot|date', 'change|shift|move it|this|to|my|the', 'actually|please|pls|rather|you make it', 'ki jagah', 'missed my|the|an appointment|visit|slot|booking', 'appointment|visit|booking miss ho|kar', 'समय|अपॉइंटमेंट|तारीख बदल*', 'रीशेड्यूल')],
  [
    'my_visit',
    c(
      `cancel|cancelled|cancle ${NOT}`,
      'cancel|cancelled|cancle mat|na',
      `${NOT} cancel|cancelled|cancle`,
      'cancel|cancelled ho|kaise|kyun|kyu',
      'cancel|cancelled to nahi',
      'why|was|is|did|has my|you|the appointment|visit|booking|cancel',
      'कैंसिल नहीं|मत|हो',
    ),
  ],
  ['cancel', c('please|pls|plz|so cancel', 'cancel please|pls|plz|kardo|kijiye|karo', 'cancel kar do|dijiye|dena|dein|den', 'कैंसिल कर दो|दीजिए|दें')],
  [
    'cannot_come',
    c(
      'nahi|nahin|nhi aa paunga|paungi|sakta|sakti|sakunga|sakungi|paya|payi',
      'nahi|nahin|nhi aaunga|aaungi|aunga|aungi',
      'nahi|nahin|nhi aa raha|rahi hoon|hun|hu',
      'cant|cannot|wont come|make|attend|reach',
      'not come|coming',
      'can not make|come|attend',
      'unable to come|make|attend|reach',
      'can|could|may|should i|we cancel',
      'cancel kar|karna|karwa sakta|sakti|sakte|padega|padegi',
      'agar|if|maybe|shayad cancel',
      'नहीं आ सकता|सकती|पाऊंगा|पाऊंगी',
      'नहीं आऊंगा|आऊंगी',
    ),
  ],
  ['cancel', c('cancel|cancle|cancell|radd', 'cancelation karna|karni|chahiye|please', 'कैंसिल|रद्द')],
  ['discount', c('discount*|concession|waive*|waiver|refund*|chhoot', 'fees|fee|bill|kuch kam', 'छूट')],
  ['prepare', c('to|i|we bring|carry', 'kya|saath|documents|papers lana|laana|laye|leke|lekar', 'documents|papers chahiye|needed|required', 'visit ke liye kya|documents', 'fasting', 'khali pet', 'क्या|साथ लाना|लेकर', 'खाली पेट')],
  ['report', c('report*|result|results|रिपोर्ट')],
  ['my_visit', c('when is|was my appointment|booking|visit|slot', 'my next appointment|visit|booking', 'my appointment|booking|visit time|date|when|timing|details|token', 'my appointment|booking|visit status|confirmed|cancelled', 'is my appointment|booking|visit', 'mera|meri|mere appointment|booking|visit|token kab|kitne|kis|kya|confirm', 'appointment|booking|visit kab|confirm|pakka hai|h|hain|tha|hua', 'appointment|booking ho gaya|gayi|gya|gai|hua', 'appointment|booking|visit kal|aaj|parso|today|tomorrow hai|h|hain|na|right|correct', 'appointment|booking|visit hai|h na', 'time kya tha', 'mera|meri time|token|number kab|kya|kitna', 'अपॉइंटमेंट|बुकिंग कल|आज|परसों है', 'अपॉइंटमेंट|बुकिंग हो|हुआ|हुई', 'token number|no|kya|kitna|kitne', 'do i have', 'मेरा|मेरी अपॉइंटमेंट कब|कितने|किस', 'अपॉइंटमेंट कब है')],
  ['contact', c('phone|mobile|contact|telephone|helpline|reception|clinic number|no', 'number do|dijiye|please|bhejo|kya|send|batao', 'clinic|reception|doctor|hospital|lab ka|ki number|no', 'फोन|क्लिनिक|का नंबर')],
  ['insurance', c('insurance|mediclaim|health|cashless|tpa card')],
  [
    'pay_how',
    c(
      'upi|gpay|paytm|phonepe|card|cards|cash|pay chalega|chalta|accept|accepted|lete|allowed',
      'accept|take upi|gpay|paytm|phonepe|card|cards|cash',
      'credit|debit card',
      'upi|gpay|paytm|phonepe|card|cash se|by|with payment|pay',
      'pay|payment by|with|through|via upi|gpay|paytm|phonepe|card|cash',
      'payment|pay mode|modes|method|methods|options',
      'यूपीआई|कार्ड|कैश चलेगा|लेते',
    ),
  ],
  ['reminder', c('reminder|reminders|रिमाइंडर')],
  ['claim', c('claim|क्लेम')],
  ['payment', c('payment*|pay|paid|upi|gpay|paytm|bill|invoice|receipt|due|dues|bakaya|भुगतान|पेमेंट|बिल')],
  ['doctor_gender', c('female|lady|ladies|male|gents|mahila doctor|doctors|dr|specialist', 'महिला|लेडी डॉक्टर')],
  ['fees', c('fee|fees|charge|charges|price|prices|rate|rates|cost|kharcha|फीस|रेट|कीमत|खर्चा')],
  ['insurance', c('insurance|cashless|tpa|mediclaim|बीमा|इंश्योरेंस')],
  ['location', c('address|location|map|maps|directions|parking|kahan|kidhar|reach|route|rasta|पता|कहां|पार्किंग|एड्रेस|लोकेशन', 'where is|are', 'how to|do come|get', 'kaise aana|aaye|aaun|jana|pahunche|pahunchu|pahunchein')],
  // Both would otherwise look like a wish to book a time.
  ['book', c('kaun|kaunse|konse|which|what doctor|doctors', 'kaun se doctor', 'doctor|doctors list', 'list of doctors')],
  // "Is an ECG available?" is about the ECG and not about opening hours.
  [
    'services',
    c(
      'test|tests|xray|ecg|ultrasound|sonography|vaccination|vaccine available|hota|hoti|karte|milta|milti',
      'xray|ecg|ultrasound|sonography|vaccination|mri|scan timing|timings|time',
      'xray|ecg|ultrasound|sonography|vaccination|mri|scan ki|ka|ke timing|timings|time',
      'available for test|tests|xray|ecg|ultrasound|sonography|vaccination',
      'collection|sampling available|hota|hoti|karte|milta|hai|h',
      'home visit|visits|service',
    ),
  ],
  ['timings', c('nahi|nhi|nahin aayenge|ayenge|aaenge|aate|baithenge|milenge', 'doctor|dr|sahab nahi|nhi|leave|chutti|absent', 'leave|chutti par|pe', 'on leave|holiday', 'aaj|kal|parso|clinic|lab|hospital|centre|center band', 'aap|ap|log band', 'डॉक्टर|कल|आज नहीं आएंगे|बैठेंगे|मिलेंगे', 'नहीं आएंगे|बैठेंगे|मिलेंगे', 'आज|कल|क्लिनिक|लैब बंद')],
  ['timings', c('what time do|does|is', 'kab|aaj|kal|kitne aayenge|ayenge|baithenge|milenge|khulta|khulte', 'doctor|dr aayenge|ayenge|baithenge|milenge|aate|baithte|hai|hain', 'डॉक्टर मिलेंगे|आएंगे|बैठेंगे|आते|हैं|है')],
  ['book', c('book|booking|appointment*|apointment*|appoint|slot|slots|milna|milne|dikhana|dikhane|consult', 'see dr|doctor|the|a', 'time chahiye|do|de', 'अपॉइंटमेंट|बुक|मिलना|दिखाना')],
  ['timings', c('timing|timings|open|closed|close|khula|khulta|khuli|available|baithte|baithti|sunday|hours', 'kitne|kab baje|tak|aate|aati', 'बैठते|खुला|खुलता|खुलते|समय|टाइमिंग', 'कितने बजे')],
  ['services', c('service|services|test|tests|checkup|xray|ultrasound|sonography|ecg|package|packages|vaccination|vaccine|sample|samples|collection|profile|scan|mri|टेस्ट|जांच|पैकेज|अल्ट्रासाउंड|एक्सरे|ईसीजी|सैंपल', 'cbc|thyroid|lipid|hba1c|vitamin|echo|tmt|eeg', 'karwana|karwani|karana|karani', 'check up')],
  ['yes', c('yes|yeah|yep|haan|han|haa|ok|okay|accha|acha|confirm|theek|thik|sure|done|great|perfect|हां|ठीक|अच्छा')],
  ['no', c('no|none|nahi|nahin|nhi|na|नहीं')],
  ['thanks', c('thanks|thank|thankyou|thanku|thnx|thx|ty|shukriya|dhanyavad|dhanyawad|धन्यवाद|शुक्रिया')],
  ['greeting', c('hi|hello|hey|namaste|namaskar|start|नमस्ते|नमस्कार', 'good morning|afternoon|evening|day', 'koi hai|h', 'anyone|anybody there|here')],
  ['noted', c('bye|goodbye|alvida|noted|hmm|hm|k|okie|बाय', 'good night')],
  // Polite in "namaste ji" and "nahi ji", and a yes on its own.
  ['yes', c('ji|जी')],
];

const bill = c('bill|bills|charge|charges|amount|बिल|चार्ज');
const complaint = c('kyun|kyu|kaise|why|how|galat|wrong|incorrect|extra|zyada|jyada|high|mistake|क्यों|कैसे|गलत|ज्यादा');
const isBillQuestion = (tokens: readonly string[]) => findNear(tokens, 4, [bill, complaint]).length > 0;

const ownChild = c(
  'beta|beti|bete|son|daughter|baby ke|ki|ka liye|appointment|booking|vaccination|vaccine|ultrasound|test|checkup',
  'bachcha|bachche|bacche|bachchi ke|ki|ka liye|appointment|booking|vaccination|vaccine|ultrasound|test|checkup',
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
    return { from: start, until: istDayAt(start, 1), exact: true, ...(day === undefined && { anyDay: true }) };
  }
  const until = part ? istDayAt(now, offset, part[2]) : istDayAt(now, offset + 1);
  const shift = day === undefined && until <= now ? 1 : 0;
  return { from: istDayAt(now, offset + shift, part?.[1] ?? 0), until: istDayAt(until, shift, part?.[2] ?? 0), exact: false };
}

const CHOICES: readonly (readonly [Concept, number])[] = [
  [c('first|1st|pehla|pehli|pahla|pahli|पहला|पहली'), 1],
  [c('second|2nd|dusra|dusri|doosra|doosri|दूसरा|दूसरी'), 2],
  [c('third|3rd|teesra|teesri|tisra|tisri|तीसरा|तीसरी'), 3],
];
/** Words around a choice that change nothing. "2 baje" is a time, so "baje" is not one of them. */
const aroundChoice = c('option|number|no|wala|wali|vala|one|please|pls|ok|okay|yes|haan|han|ji|the|book|kar|karo|do|dijiye|theek|thik|hai|sir|madam|i|want|slot|time|chalega|fine|वाला|वाली|नंबर|कर|दो|जी|हां|बुक');
const MAX_WORDS_WITH_CHOICE = 6;

function findChoice(tokens: readonly string[]): number | undefined {
  if (tokens.length > MAX_WORDS_WITH_CHOICE) return undefined;
  const others = tokens.filter((token) => !has(aroundChoice, [token]));
  const [word] = others;
  if (word === undefined || others.length > 1) return undefined;
  return /^\d{1,2}$/.test(word) ? Number(word) : CHOICES.find(([concept]) => has(concept, [word]))?.[1];
}

const otherTimes = c('koi aur|or', 'aur koi|time|slot|slots|times|options|option', 'other|another|different|more time|times|slot|slots|option|options|day', 'any other', 'dusra|doosra|dusre time|slot|din', 'और कोई|समय', 'कोई और|दूसरा');

const imaging = c('ultrasound|sonography|usg|अल्ट्रासाउंड|सोनोग्राफी');
const vaccine = c('vaccination|vaccinations|vaccine|vaccines|tika|teeka|टीका');
const test = c('test|tests|xray|ecg|eeg|echo|tmt|cbc', 'scan|mri|mammography|lipid|hba1c|package|packages|checkups', 'home|sample|samples collection|sample|samples|sampling', 'sample|samples lena|lene|le|dena|dene|de|collect', 'full body', 'health|family|wellness checkup', 'टेस्ट|जांच|पैकेज|एक्सरे|ईसीजी|सैंपल');
const haveItDone = c('karwana|karwani|karana|karani|करवाना|करवानी|कराना|करानी');
const anyDoctor = c('doctor|doctors|dr|specialist|डॉक्टर');
const IMAGING_DOCTOR = /radiolog|sonolog|ultrasound|imaging/i;

/**
 * Tells a visit for a test, a package or a sample collection from a visit to a doctor. Offering a doctor's times for a
 * blood test would be wrong, so staff agree a time. An ultrasound is done by a doctor, so its times can be offered.
 */
export function forTest(message: string, understanding: Understanding, doctors: readonly Doctor[]): Understanding {
  const tokens = tokenize(message);
  const { intent, speciality, window, forChild } = understanding;
  const isImaging = has(imaging, tokens);
  // Children get their vaccines from the children's doctor.
  const isTest = isImaging || has(test, tokens) || (!forChild && has(vaccine, tokens));
  // "Heart checkup karwana hai" is a visit to that doctor.
  if (intent === 'services' && !isTest && speciality !== undefined && has(haveItDone, tokens)) return { ...understanding, intent: 'book' };
  const wantsIt = intent === 'book' || (intent === 'services' && has(haveItDone, tokens) && (isImaging || window !== undefined));
  if (!isTest || !wantsIt || speciality !== undefined || has(anyDoctor, tokens)) return understanding;
  const doctor = isImaging ? doctors.find((item) => IMAGING_DOCTOR.test(item.speciality)) : undefined;
  return doctor ? { ...understanding, intent: 'book', speciality: doctor.speciality } : { ...understanding, intent: 'book_test' };
}

const languages: readonly (readonly [Language, Concept])[] = [['hi', c('hindi|हिंदी')], ['hinglish', c('hinglish')], ['en', c('english|अंग्रेजी')]];
const [saysYes, saysNo] = (['yes', 'no'] as const).map((name) => intents.find(([intent]) => intent === name)?.[1]);
const contains = (tokens: readonly string[], name: string) => ` ${tokens.join(' ')} `.includes(` ${tokenize(name).join(' ')} `);

/** Works out what a patient is asking for, using rules only. `insurers` are the ones the clinic has written about. */
export function understand(message: string, now: Date, doctors: readonly Doctor[], insurers: readonly string[] = []): Understanding {
  const text = readEmoji(message);
  const tokens = tokenize(text);
  const doctor = doctors.find((item) => tokenize(item.name).some((word) => word.length > 2 && tokens.includes(word)));
  const speciality = doctor?.speciality ?? specialities.find(([, concept]) => has(concept, tokens))?.[0] ?? doctors.find((item) => contains(tokens, item.speciality))?.speciality;
  const window = findWindow(text, tokens, now);
  const first = isStopRequest(text) ? 'stop' : intents.find(([, concept]) => has(concept, tokens))?.[0];
  const found = (first === 'payment' && isBillQuestion(tokens) ? 'bill_question' : first) ?? (insurers.some((name) => contains(tokens, name)) ? 'insurance' : undefined);
  // "Theek hai, nahi" could mean either, so a person decides.
  const isBoth = (found === 'yes' || found === 'no') && saysYes?.isIn(tokens) && saysNo?.isIn(tokens);
  const intent = isBoth ? undefined : found;
  const choice = findChoice(tokens);
  const language = intent === 'language' ? languages.find(([, concept]) => has(concept, tokens))?.[0] : undefined;
  return { language, intent: intent ?? (speciality ? 'book' : undefined), doctorId: doctor?.id, speciality, window, choice, otherTimes: has(otherTimes, tokens) || undefined, forChild: has(ownChild, tokens) || undefined };
}
