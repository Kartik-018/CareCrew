import { toIst, type Language } from '@carecrew/core';

type Text<Values extends unknown[]> = Readonly<Record<Language, (...values: Values) => string>>;

/** Fixed wording for every message agents can send. Each one is checked by the Supervisor before it goes out. */
export const wording = {
  notice: {
    en: (clinic) => `${clinic} uses this chat to help you with visits. Reply STOP at any time to end messages.`,
    hi: (clinic) => `${clinic} इस चैट से आपकी विज़िट में मदद करता है। मैसेज बंद करने के लिए कभी भी STOP लिखें।`,
    hinglish: (clinic) => `${clinic} is chat se aapki visit mein help karta hai. Messages band karne ke liye kabhi bhi STOP likhein.`,
  },
  greeting: {
    en: () => 'Hello! I can help you book, change or cancel an appointment, or answer questions about the clinic.',
    hi: () => 'नमस्ते! मैं अपॉइंटमेंट बुक करने, बदलने या कैंसिल करने में और क्लिनिक की जानकारी देने में मदद कर सकता हूँ।',
    hinglish: () => 'Namaste! Main appointment book, change ya cancel karne mein aur clinic ki jaankari dene mein help kar sakta hoon.',
  },
  thanks: {
    en: () => 'You are welcome!',
    hi: () => 'आपका स्वागत है!',
    hinglish: () => 'Aapka swagat hai!',
  },
  sharedWithDoctor: {
    en: () => "I've shared this with the doctor's team; they will get back to you.",
    hi: () => 'मैंने यह डॉक्टर की टीम को भेज दिया है; वे आपसे संपर्क करेंगे।',
    hinglish: () => 'Maine yeh doctor ki team ko bhej diya hai; woh aapse contact karenge.',
  },
  sharedWithStaff: {
    en: () => 'Thank you. A member of our team will reply to you here.',
    hi: () => 'धन्यवाद। हमारी टीम का एक सदस्य आपको यहीं जवाब देगा।',
    hinglish: () => 'Thank you. Hamari team ka ek member aapko yahin reply karega.',
  },
  offerSlots: {
    en: (doctor, slots) => `${doctor} is available at these times:\n${slots}\nReply with the number you prefer.`,
    hi: (doctor, slots) => `${doctor} इन समय पर उपलब्ध हैं:\n${slots}\nअपनी पसंद का नंबर भेजें।`,
    hinglish: (doctor, slots) => `${doctor} in timings par available hain:\n${slots}\nApni pasand ka number reply karein.`,
  },
  noSlots: {
    en: (doctor) => `${doctor} has no open time then. Please tell me another day.`,
    hi: (doctor) => `${doctor} के पास उस समय जगह नहीं है। कृपया कोई और दिन बताएँ।`,
    hinglish: (doctor) => `${doctor} ke paas us time slot nahi hai. Please koi aur din batayein.`,
  },
  nextSlots: {
    en: (doctor, slots) => `${doctor} has no open time then. The next open times are:\n${slots}\nReply with the number you prefer.`,
    hi: (doctor, slots) => `${doctor} के पास उस समय जगह नहीं है। अगले खाली समय ये हैं:\n${slots}\nअपनी पसंद का नंबर भेजें।`,
    hinglish: (doctor, slots) => `${doctor} ke paas us time slot nahi hai. Agle khaali timings yeh hain:\n${slots}\nApni pasand ka number reply karein.`,
  },
  askSpeciality: {
    en: (list) => `Which doctor would you like to see? We have: ${list}.`,
    hi: (list) => `आप किस डॉक्टर से मिलना चाहते हैं? हमारे यहाँ हैं: ${list}।`,
    hinglish: (list) => `Aap kis doctor se milna chahte hain? Hamare yahan hain: ${list}.`,
  },
  booked: {
    en: (doctor, time, token) => `Your appointment with ${doctor} is confirmed for ${time}. Token ${token}.`,
    hi: (doctor, time, token) => `${doctor} के साथ आपका अपॉइंटमेंट ${time} पर पक्का है। टोकन ${token}।`,
    hinglish: (doctor, time, token) => `${doctor} ke saath aapka appointment ${time} par confirm hai. Token ${token}.`,
  },
  slotTaken: {
    en: () => 'Sorry, that time was just taken. Here are the next ones.',
    hi: () => 'माफ़ कीजिए, वह समय अभी भर गया। अगले समय ये हैं।',
    hinglish: () => 'Sorry, woh time abhi book ho gaya. Agle timings yeh hain.',
  },
  reminder: {
    en: (doctor, time, token) => `Reminder: your appointment with ${doctor} is at ${time}. Token ${token}.`,
    hi: (doctor, time, token) => `याद दिला दें: ${doctor} के साथ आपका अपॉइंटमेंट ${time} पर है। टोकन ${token}।`,
    hinglish: (doctor, time, token) => `Reminder: ${doctor} ke saath aapka appointment ${time} par hai. Token ${token}.`,
  },
  cancelled: {
    en: (doctor, time) => `Your appointment with ${doctor} at ${time} is cancelled.`,
    hi: (doctor, time) => `${doctor} के साथ ${time} का आपका अपॉइंटमेंट कैंसिल कर दिया गया है।`,
    hinglish: (doctor, time) => `${doctor} ke saath ${time} ka aapka appointment cancel kar diya hai.`,
  },
  noAppointment: {
    en: () => 'I could not find an upcoming appointment. Would you like to book one?',
    hi: () => 'मुझे कोई आने वाला अपॉइंटमेंट नहीं मिला। क्या आप नया बुक करना चाहेंगे?',
    hinglish: () => 'Mujhe koi upcoming appointment nahi mila. Kya aap naya book karna chahenge?',
  },
  fee: {
    en: (doctor, fee) => `The consultation fee for ${doctor} is ${fee}.`,
    hi: (doctor, fee) => `${doctor} की कंसल्टेशन फीस ${fee} है।`,
    hinglish: (doctor, fee) => `${doctor} ki consultation fee ${fee} hai.`,
  },
  address: {
    en: (clinic, address) => `${clinic} is at ${address}.`,
    hi: (clinic, address) => `${clinic} का पता: ${address}।`,
    hinglish: (clinic, address) => `${clinic} ka address: ${address}.`,
  },
  hours: {
    en: (clinic, hours) => `${clinic} timings:\n${hours}`,
    hi: (clinic, hours) => `${clinic} का समय:\n${hours}`,
    hinglish: (clinic, hours) => `${clinic} ki timings:\n${hours}`,
  },
  stopped: {
    en: () => 'You will not get any more messages from us. Reply START to turn them on again.',
    hi: () => 'अब आपको हमारी ओर से मैसेज नहीं आएँगे। फिर से शुरू करने के लिए START लिखें।',
    hinglish: () => 'Ab aapko hamari taraf se messages nahi aayenge. Phir se start karne ke liye START likhein.',
  },
  discountDraft: {
    en: () => 'Thank you for asking. We can offer you a discount on this visit. Please ask at the front desk.',
    hi: () => 'पूछने के लिए धन्यवाद। हम इस विज़िट पर आपको छूट दे सकते हैं। कृपया फ़्रंट डेस्क पर पूछें।',
    hinglish: () => 'Poochne ke liye thank you. Hum is visit par aapko discount de sakte hain. Please front desk par poochein.',
  },
} satisfies Record<string, Text<string[]>>;

const LOCALE: Readonly<Record<Language, string>> = { en: 'en-IN', hi: 'hi-IN', hinglish: 'en-IN' };

/** "Sat, 26 Dec, 5:00 pm" in India time. */
export function formatTime(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(LOCALE[language], {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatRupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(paise / 100);
}

const HINGLISH_WORDS = /\b(hai|hain|ka|ki|ke|ko|se|mein|kya|chahiye|karna|karo|kab|kal|aaj|nahi|nahin|mujhe|mera|meri|haan|ji|baje|bhej|kitni|kitna|raha|rahi|hoon|namaste|jeena|jaan|dard)\b/i;

/** Replies in the language of the message. A message too short to tell keeps the patient's last language. */
export function detectLanguage(text: string, previous: Language): Language {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (HINGLISH_WORDS.test(text)) return 'hinglish';
  return text.trim().split(/\s+/).length >= 3 ? 'en' : previous;
}

export function sameIstDay(a: Date, b: Date): boolean {
  const [x, y] = [toIst(a), toIst(b)];
  return x.year === y.year && x.month === y.month && x.day === y.day;
}
