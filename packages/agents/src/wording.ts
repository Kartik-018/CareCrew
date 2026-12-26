import { NATIONAL_EMERGENCY_NUMBER } from '@carecrew/config';
import { toIst, type AgentId, type Language } from '@carecrew/core';

type Text<Values extends unknown[]> = Readonly<Record<Language, (...values: Values) => string>>;

/** Word lists cannot know every way to describe an emergency, so every reply that asks the patient to wait says this too. */
const CALL_112: Readonly<Record<Language, string>> = {
  en: `If this may be an emergency, call ${NATIONAL_EMERGENCY_NUMBER} now.`,
  hi: `अगर यह इमरजेंसी हो सकती है, तो अभी ${NATIONAL_EMERGENCY_NUMBER} पर कॉल करें।`,
  hinglish: `Agar yeh emergency ho sakti hai, to abhi ${NATIONAL_EMERGENCY_NUMBER} par call karein.`,
};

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
  noted: {
    en: () => 'Okay. You can write here any time you need us.',
    hi: () => 'ठीक है। ज़रूरत हो तो कभी भी यहाँ लिखें।',
    hinglish: () => 'Theek hai. Zaroorat ho to kabhi bhi yahan likhein.',
  },
  phone: {
    en: (clinic, phone) => `You can call ${clinic} on ${phone}.`,
    hi: (clinic, phone) => `आप ${clinic} को ${phone} पर कॉल कर सकते हैं।`,
    hinglish: (clinic, phone) => `Aap ${clinic} ko ${phone} par call kar sakte hain.`,
  },
  cannotOpen: {
    en: () => `I can only read written messages. Our team has been told that you sent this. Please write what you need here. ${CALL_112.en}`,
    hi: () => `मैं सिर्फ़ लिखे हुए मैसेज पढ़ सकता हूँ। हमारी टीम को बता दिया गया है कि आपने यह भेजा है। आपको क्या चाहिए, कृपया यहाँ लिखें। ${CALL_112.hi}`,
    hinglish: () => `Main sirf likhe hue messages padh sakta hoon. Hamari team ko bata diya hai ki aapne yeh bheja hai. Aapko kya chahiye, please yahan likhein. ${CALL_112.hinglish}`,
  },
  askPhone: {
    en: () => 'WhatsApp does not show us your phone number. Please tap the button to share it, so that the clinic can call you if needed.',
    hi: () => 'WhatsApp हमें आपका फ़ोन नंबर नहीं दिखाता। कृपया बटन दबाकर उसे शेयर करें, ताकि ज़रूरत होने पर क्लिनिक आपको कॉल कर सके।',
    hinglish: () => 'WhatsApp humein aapka phone number nahi dikhata. Please button dabakar use share karein, taaki zaroorat hone par clinic aapko call kar sake.',
  },
  sharedWithDoctor: {
    en: () => `I've shared this with the doctor's team; they will get back to you. ${CALL_112.en}`,
    hi: () => `मैंने यह डॉक्टर की टीम को भेज दिया है; वे आपसे संपर्क करेंगे। ${CALL_112.hi}`,
    hinglish: () => `Maine yeh doctor ki team ko bhej diya hai; woh aapse contact karenge. ${CALL_112.hinglish}`,
  },
  sharedWithStaff: {
    en: () => 'Thank you. A member of our team will reply to you here.',
    hi: () => 'धन्यवाद। हमारी टीम का एक सदस्य आपको यहीं जवाब देगा।',
    hinglish: () => 'Thank you. Hamari team ka ek member aapko yahin reply karega.',
  },
  /** For a message with words that the crew does not know. One of them may describe an emergency. */
  notUnderstood: {
    en: () => `Thank you. A member of our team will reply to you here. ${CALL_112.en}`,
    hi: () => `धन्यवाद। हमारी टीम का एक सदस्य आपको यहीं जवाब देगा। ${CALL_112.hi}`,
    hinglish: () => `Thank you. Hamari team ka ek member aapko yahin reply karega. ${CALL_112.hinglish}`,
  },
  pleaseVisit: {
    en: () => "The doctor's team would like to see you in person about this. Reply BOOK to choose a time.",
    hi: () => 'डॉक्टर की टीम इस बारे में आपसे मिलना चाहती है। समय चुनने के लिए BOOK लिखें।',
    hinglish: () => 'Doctor ki team is baare mein aapse milna chahti hai. Time choose karne ke liye BOOK reply karein.',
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
    en: (list) => `Which doctor would you like to see?\n${list}\nReply with the number.`,
    hi: (list) => `आप किस डॉक्टर से मिलना चाहते हैं?\n${list}\nनंबर भेजें।`,
    hinglish: (list) => `Aap kis doctor se milna chahte hain?\n${list}\nNumber reply karein.`,
  },
  otherTime: {
    en: () => 'Okay. Which day or time suits you better? For example, write "Monday evening".',
    hi: () => 'ठीक है। आपके लिए कौन सा दिन या समय सही रहेगा? जैसे लिखें "सोमवार शाम"।',
    hinglish: () => 'Theek hai. Aapke liye kaunsa din ya time sahi rahega? Jaise likhein "Monday shaam".',
  },
  offerExpired: {
    en: () => 'Those times may have changed. Here are the next ones.',
    hi: () => 'वे समय बदल चुके हो सकते हैं। अगले समय ये हैं।',
    hinglish: () => 'Woh timings badal chuki ho sakti hain. Agle timings yeh hain.',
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
    en: (doctor, time, token) => `Reminder: your appointment with ${doctor} is at ${time}. Token ${token}. See you then.`,
    hi: (doctor, time, token) => `याद दिला दें: ${doctor} के साथ आपका अपॉइंटमेंट ${time} पर है। आपका टोकन नंबर ${token} है।`,
    hinglish: (doctor, time, token) => `Reminder: ${doctor} ke saath aapka appointment ${time} par hai. Aapka token number ${token} hai.`,
  },
  cancelled: {
    en: (doctor, time) => `Your appointment with ${doctor} at ${time} is cancelled.`,
    hi: (doctor, time) => `${doctor} के साथ ${time} का आपका अपॉइंटमेंट कैंसिल कर दिया गया है।`,
    hinglish: (doctor, time) => `${doctor} ke saath ${time} ka aapka appointment cancel kar diya hai.`,
  },
  cannotCome: {
    en: () => 'No problem. If you do not need the visit any more, reply CANCEL. Or choose a new time.',
    hi: () => 'कोई बात नहीं। अगर अब विज़िट की ज़रूरत नहीं है, तो CANCEL लिखें। या नया समय चुनें।',
    hinglish: () => 'Koi baat nahi. Agar ab visit ki zaroorat nahi hai, to CANCEL reply karein. Ya naya time choose karein.',
  },
  whichVisit: {
    en: (list) => `You have more than one visit:\n${list}\nPlease write again with the doctor's name, so that I change the right one.`,
    hi: (list) => `आपकी एक से ज़्यादा विज़िट हैं:\n${list}\nकृपया डॉक्टर के नाम के साथ दोबारा लिखें, ताकि मैं सही विज़िट बदलूँ।`,
    hinglish: (list) => `Aapki ek se zyada visits hain:\n${list}\nPlease doctor ke naam ke saath dobara likhein, taaki main sahi visit badal sakun.`,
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
  closed: { en: () => 'closed', hi: () => 'बंद', hinglish: () => 'band' },
  notAvailable: { en: () => 'not available', hi: () => 'उपलब्ध नहीं', hinglish: () => 'available nahi' },
  stopped: {
    en: () => 'You will not get any more messages from us. Reply START to turn them on again.',
    hi: () => 'अब आपको हमारी ओर से मैसेज नहीं आएँगे। फिर से शुरू करने के लिए START लिखें।',
    hinglish: () => 'Ab aapko hamari taraf se messages nahi aayenge. Phir se start karne ke liye START likhein.',
  },
  waitlistHint: {
    en: () => 'Or reply WAITLIST, and we will tell you if the time you asked for opens up.',
    hi: () => 'या WAITLIST लिखें, आपका पसंदीदा समय खाली होने पर हम आपको बताएँगे।',
    hinglish: () => 'Ya WAITLIST reply karein, aapka time khaali hone par hum aapko batayenge.',
  },
  waitlistJoined: {
    en: (doctor) => `You are on the waitlist for ${doctor}. We will message you here if a time opens.`,
    hi: (doctor) => `आप ${doctor} की वेटलिस्ट में हैं। समय खाली होने पर हम आपको यहीं बताएँगे।`,
    hinglish: (doctor) => `Aap ${doctor} ki waitlist mein hain. Time khaali hone par hum aapko yahin batayenge.`,
  },
  slotOpened: {
    en: (doctor, time) => `A time has opened with ${doctor} at ${time}. Reply YES to book it. We will hold it for 30 minutes.`,
    hi: (doctor, time) => `नमस्ते! ${doctor} के साथ एक समय खाली हुआ है: ${time}। बुक करने के लिए YES लिखें। हम इसे 30 मिनट तक रखेंगे।`,
    hinglish: (doctor, time) => `Namaste! ${doctor} ke saath ek time khaali hua hai: ${time}. Book karne ke liye YES reply karein. Hum ise 30 minute tak hold karenge.`,
  },
  offerDeclined: {
    en: () => 'No problem. Write to us any time you want to book.',
    hi: () => 'कोई बात नहीं। जब भी बुक करना हो, हमें लिखें।',
    hinglish: () => 'Koi baat nahi. Jab bhi book karna ho, humein message karein.',
  },
  missedVisit: {
    en: (doctor) => `We missed you at your visit with ${doctor}. Reply BOOK to choose another time.`,
    hi: (doctor) => `आप ${doctor} के साथ अपनी विज़िट पर नहीं आ सके। दूसरा समय चुनने के लिए BOOK लिखें।`,
    hinglish: (doctor) => `Namaste! ${doctor} ke saath aapki visit miss ho gayi. Doosra time choose karne ke liye BOOK reply karein.`,
  },
  visitMoved: {
    en: (doctor, time, token) => `Your appointment with ${doctor} has moved to ${time}. Token ${token}. Reply RESCHEDULE for a different time.`,
    hi: (doctor, time, token) => `नमस्ते! ${doctor} के साथ आपका अपॉइंटमेंट अब ${time} पर है। टोकन ${token}। दूसरे समय के लिए RESCHEDULE लिखें।`,
    hinglish: (doctor, time, token) => `Namaste! ${doctor} ke saath aapka appointment ab ${time} par hai. Token ${token}. Doosre time ke liye RESCHEDULE reply karein.`,
  },
  visitCancelled: {
    en: (doctor, time) => `We are sorry. Your appointment with ${doctor} on ${time} is cancelled by the clinic. Reply BOOK to choose another time.`,
    hi: (doctor, time) => `हमें खेद है। ${doctor} के साथ ${time} का आपका अपॉइंटमेंट क्लिनिक ने रद्द कर दिया है। दूसरा समय चुनने के लिए BOOK लिखें।`,
    hinglish: (doctor, time) => `Sorry, ${doctor} ke saath ${time} ka aapka appointment clinic ne cancel kar diya hai. Doosra time choose karne ke liye BOOK reply karein.`,
  },
  registration: {
    en: (url) => `Before your visit, please fill in this short form: ${url}`,
    hi: (url) => `विज़िट से पहले कृपया यह छोटा फ़ॉर्म भरें: ${url}`,
    hinglish: (url) => `Visit se pehle please yeh chhota form bhar dein: ${url}`,
  },
  preparation: {
    en: (clinic, text) => `From ${clinic}: ${text}`,
    hi: (clinic, text) => `${clinic} की ओर से: ${text}`,
    hinglish: (clinic, text) => `${clinic} ki taraf se: ${text}`,
  },
  askChild: {
    en: () => "Please send the child's full name and date of birth, such as: Asha Demo, 14-05-2018",
    hi: () => 'कृपया बच्चे का पूरा नाम और जन्मतिथि भेजें, जैसे: Asha Demo, 14-05-2018',
    hinglish: () => 'Please bachche ka poora naam aur date of birth bhejein, jaise: Asha Demo, 14-05-2018',
  },
  guardianConsent: {
    en: (text) => `${text}\nIf you agree, reply with the 6-digit code we sent you by SMS.`,
    hi: (text) => `${text}\nअगर आप सहमत हैं, तो SMS से भेजा गया 6 अंकों का कोड यहाँ लिखें।`,
    hinglish: (text) => `${text}\nAgar aap agree karte hain, to SMS se bheja gaya 6-digit code yahan reply karein.`,
  },
  guardianThanks: {
    en: () => 'Thank you. Your agreement is saved.',
    hi: () => 'धन्यवाद। आपकी सहमति सेव हो गई है।',
    hinglish: () => 'Thank you. Aapki consent save ho gayi hai.',
  },
  reportReady: {
    en: (clinic) => `Your report from ${clinic} is ready. Reply REPORT to get it safely.`,
    hi: (clinic) => `नमस्ते! ${clinic} से आपकी रिपोर्ट तैयार है। सुरक्षित तरीके से पाने के लिए REPORT लिखें।`,
    hinglish: (clinic) => `Namaste! ${clinic} se aapki report ready hai. Safely paane ke liye REPORT reply karein.`,
  },
  reportProcessing: {
    en: () => 'Your report is not ready yet. We will message you here when it is.',
    hi: () => 'आपकी रिपोर्ट अभी तैयार नहीं है। तैयार होते ही हम आपको यहीं बताएँगे।',
    hinglish: () => 'Aapki report abhi ready nahi hai. Ready hote hi hum aapko yahin batayenge.',
  },
  askCode: {
    en: () => 'To keep your details private, please reply with the 6-digit code we just sent you by SMS.',
    hi: () => 'आपकी जानकारी निजी रखने के लिए, SMS से भेजा गया 6 अंकों का कोड यहाँ लिखें।',
    hinglish: () => 'Aapki details private rakhne ke liye, SMS se bheja gaya 6-digit code yahan reply karein.',
  },
  askBirthDate: {
    en: () => 'Thank you. Now please reply with your date of birth, such as 15-08-1990.',
    hi: () => 'धन्यवाद। अब कृपया अपनी जन्मतिथि लिखें, जैसे 15-08-1990।',
    hinglish: () => 'Thank you. Ab please apni date of birth reply karein, jaise 15-08-1990.',
  },
  doesNotMatch: {
    en: () => 'That does not match our records. Please check and send it again.',
    hi: () => 'यह हमारे रिकॉर्ड से मेल नहीं खाता। कृपया जाँचकर फिर से भेजें।',
    hinglish: () => 'Yeh hamare record se match nahi karta. Please check karke phir se bhejein.',
  },
  codeExpired: {
    en: () => 'That code has expired. We have sent you a new one by SMS.',
    hi: () => 'वह कोड अब काम नहीं करता। हमने SMS से नया कोड भेजा है।',
    hinglish: () => 'Woh code expire ho gaya. Humne SMS se naya code bheja hai.',
  },
  reportLink: {
    en: (url) => `Thank you, you are confirmed. Here is your report: ${url}\nThe link works for 24 hours. If you have a question about it, write here and the doctor's team will answer.`,
    hi: (url) => `धन्यवाद, आपकी पहचान पक्की हो गई। यह रही आपकी रिपोर्ट: ${url}\nलिंक 24 घंटे तक चलेगा। कोई सवाल हो तो यहीं लिखें, डॉक्टर की टीम जवाब देगी।`,
    hinglish: (url) => `Thank you, aapki pehchaan confirm ho gayi. Yeh rahi aapki report: ${url}\nLink 24 ghante tak chalega. Koi sawaal ho to yahin likhein, doctor ki team jawab degi.`,
  },
  followUpDue: {
    en: (doctor, date) => `Your next visit with ${doctor} is due around ${date}. Reply BOOK to choose a time.`,
    hi: (doctor, date) => `नमस्ते! ${doctor} के साथ आपकी अगली विज़िट ${date} के आसपास है। समय चुनने के लिए BOOK लिखें।`,
    hinglish: (doctor, date) => `Namaste! ${doctor} ke saath aapki agli visit ${date} ke aaspaas hai. Time choose karne ke liye BOOK reply karein.`,
  },
  careReminder: {
    en: (doctor, text) => `Reminder from ${doctor} for you: ${text} Reply STOP to end all messages.`,
    hi: (doctor, text) => `नमस्ते! ${doctor} की ओर से रिमाइंडर: ${text} सभी मैसेज बंद करने के लिए STOP लिखें।`,
    hinglish: (doctor, text) => `Namaste! ${doctor} ki taraf se reminder: ${text} Sabhi messages band karne ke liye STOP reply karein.`,
  },
  careNotice: {
    en: (doctor) => `Hello! ${doctor} has left a reminder for you. Reply REMINDER to read it.`,
    hi: (doctor) => `नमस्ते! ${doctor} ने आपके लिए एक रिमाइंडर छोड़ा है। पढ़ने के लिए REMINDER लिखें।`,
    hinglish: (doctor) => `Namaste! ${doctor} ne aapke liye ek reminder chhoda hai. Padhne ke liye REMINDER reply karein.`,
  },
  dues: {
    en: (amount, url) => `You have ${amount} to pay. You can pay here: ${url}`,
    hi: (amount, url) => `आपको ${amount} का भुगतान करना है। यहाँ भुगतान कर सकते हैं: ${url}`,
    hinglish: (amount, url) => `Aapka ${amount} ka payment baaki hai. Yahan pay kar sakte hain: ${url}`,
  },
  noDues: {
    en: () => 'You have nothing to pay right now.',
    hi: () => 'अभी आपका कोई भुगतान बाकी नहीं है।',
    hinglish: () => 'Abhi aapka koi payment baaki nahi hai.',
  },
  paymentDue: {
    en: (clinic, amount, url) => `A gentle reminder from ${clinic}: a payment of ${amount} is still due. You can pay here: ${url} If you have already paid, no action is needed.`,
    hi: (clinic, amount, url) => `नमस्ते! ${clinic} की ओर से याद दिला दें: ${amount} का भुगतान बाकी है। यहाँ भुगतान कर सकते हैं: ${url} अगर भुगतान हो चुका है, तो कुछ करने की ज़रूरत नहीं है।`,
    hinglish: (clinic, amount, url) => `Namaste! ${clinic} ki taraf se reminder: ${amount} ka payment baaki hai. Yahan pay kar sakte hain: ${url} Agar payment ho chuka hai to kuch karne ki zaroorat nahi hai.`,
  },
  paymentReceived: {
    en: (amount) => `We have received your payment of ${amount}. Thank you.`,
    hi: (amount) => `हमें आपका ${amount} का भुगतान मिल गया है। धन्यवाद।`,
    hinglish: (amount) => `Humein aapka ${amount} ka payment mil gaya hai. Thank you.`,
  },
  claim_submitted: {
    en: () => 'Your insurance claim has been sent to the insurer. We will tell you here when they reply.',
    hi: () => 'आपका बीमा क्लेम कंपनी को भेज दिया गया है। जवाब आने पर हम आपको यहीं बताएँगे।',
    hinglish: () => 'Aapka insurance claim company ko bhej diya hai. Reply aane par hum aapko yahin batayenge.',
  },
  claim_approved: {
    en: () => 'Your insurance claim has been approved.',
    hi: () => 'आपका बीमा क्लेम मंज़ूर हो गया है।',
    hinglish: () => 'Aapka insurance claim approve ho gaya hai.',
  },
  claim_rejected: {
    en: () => 'Your insurance claim was not approved. Our billing team will help you with the next step.',
    hi: () => 'आपका बीमा क्लेम मंज़ूर नहीं हुआ। अगले कदम में हमारी बिलिंग टीम आपकी मदद करेगी।',
    hinglish: () => 'Aapka insurance claim approve nahi hua. Agle step mein hamari billing team aapki help karegi.',
  },
  feedbackRequest: {
    en: (doctor) => `How was your visit with ${doctor}? Reply with a number from 1 (poor) to 5 (very good).`,
    hi: (doctor) => `नमस्ते! ${doctor} के साथ आपकी विज़िट कैसी रही? 1 (खराब) से 5 (बहुत अच्छी) तक एक नंबर भेजें।`,
    hinglish: (doctor) => `Namaste! ${doctor} ke saath aapki visit kaisi rahi? 1 (kharab) se 5 (bahut achhi) tak ek number reply karein.`,
  },
  feedbackGood: {
    en: () => 'Thank you! We are glad your visit went well.',
    hi: () => 'धन्यवाद! हमें खुशी है कि आपकी विज़िट अच्छी रही।',
    hinglish: () => 'Thank you! Humein khushi hai ki aapki visit achhi rahi.',
  },
  reviewRequest: {
    en: (url) => `Thank you! We are glad your visit went well. If you have a minute, a review helps others find us: ${url}`,
    hi: (url) => `धन्यवाद! हमें खुशी है कि आपकी विज़िट अच्छी रही। एक मिनट हो तो रिव्यू लिखें, इससे दूसरों को मदद मिलती है: ${url}`,
    hinglish: (url) => `Thank you! Humein khushi hai ki aapki visit achhi rahi. Ek minute ho to review likhein, isse doosron ko help milti hai: ${url}`,
  },
  feedbackSorry: {
    en: () => 'We are sorry your visit was not good. Our manager has been told. What went wrong? You can write it here.',
    hi: () => 'हमें खेद है कि आपकी विज़िट अच्छी नहीं रही। हमारे मैनेजर को बता दिया गया है। क्या गलत हुआ? यहाँ लिख सकते हैं।',
    hinglish: () => 'Humein afsos hai ki aapki visit achhi nahi rahi. Hamare manager ko bata diya hai. Kya galat hua? Yahan likh sakte hain.',
  },
  feedbackNoted: {
    en: () => 'Thank you for telling us. Our manager will contact you.',
    hi: () => 'बताने के लिए धन्यवाद। हमारे मैनेजर आपसे संपर्क करेंगे।',
    hinglish: () => 'Batane ke liye thank you. Hamare manager aapse contact karenge.',
  },
  services: {
    en: (list) => `We offer:\n${list}`,
    hi: (list) => `हमारी सेवाएँ:\n${list}`,
    hinglish: (list) => `Hamari services:\n${list}`,
  },
  insurers: {
    en: (list) => `We work with these insurers:\n${list}`,
    hi: (list) => `हम इन बीमा कंपनियों के साथ काम करते हैं:\n${list}`,
    hinglish: (list) => `Hum in insurance companies ke saath kaam karte hain:\n${list}`,
  },
  discountDraft: {
    en: () => 'Thank you for asking. We can offer you a discount on this visit. Please ask at the front desk.',
    hi: () => 'पूछने के लिए धन्यवाद। हम इस विज़िट पर आपको छूट दे सकते हैं। कृपया फ़्रंट डेस्क पर पूछें।',
    hinglish: () => 'Poochne ke liye thank you. Hum is visit par aapko discount de sakte hain. Please front desk par poochein.',
  },
} satisfies Record<string, Text<string[]>>;

/**
 * Messages the clinic may start itself. After 24 hours without a message from the patient, WhatsApp allows only
 * approved templates, so each one here is also a template with the same words.
 */
export const TEMPLATES = {
  appointment_reminder: { wording: 'reminder', values: ['doctor', 'time', 'token'], agent: 'scheduler' },
  visit_moved: { wording: 'visitMoved', values: ['doctor', 'time', 'token'], agent: 'scheduler' },
  visit_cancelled: { wording: 'visitCancelled', values: ['doctor', 'time'], agent: 'scheduler' },
  missed_visit: { wording: 'missedVisit', values: ['doctor'], agent: 'scheduler' },
  slot_opened: { wording: 'slotOpened', values: ['doctor', 'time'], agent: 'scheduler' },
  report_ready: { wording: 'reportReady', values: ['clinic'], agent: 'reports' },
  follow_up_due: { wording: 'followUpDue', values: ['doctor', 'date'], agent: 'follow_up' },
  care_reminder: { wording: 'careReminder', values: ['doctor', 'text'], agent: 'follow_up' },
  care_notice: { wording: 'careNotice', values: ['doctor'], agent: 'follow_up' },
  payment_due: { wording: 'paymentDue', values: ['clinic', 'amount', 'link'], agent: 'billing' },
  feedback_request: { wording: 'feedbackRequest', values: ['doctor'], agent: 'feedback' },
} as const satisfies Record<string, { wording: keyof typeof wording; values: readonly string[]; agent: AgentId }>;
export type TemplateName = keyof typeof TEMPLATES;

const fill = (name: TemplateName, language: Language) => wording[TEMPLATES[name].wording][language] as (...values: string[]) => string;

export function templateText(name: TemplateName, language: Language, values: readonly string[]): string {
  return fill(name, language)(...values);
}

/** The template as WhatsApp stores it, with {{1}} in place of each value. */
export function templateBody(name: TemplateName, language: Language): string {
  return fill(name, language)(...TEMPLATES[name].values.map((_, index) => `{{${index + 1}}}`));
}

export const LOCALE: Readonly<Record<Language, string>> = { en: 'en-IN', hi: 'hi-IN', hinglish: 'en-IN' };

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

/** "5 January" in India time. */
export function formatDay(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(LOCALE[language], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' }).format(new Date(iso));
}

export function formatRupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(paise / 100);
}

const HINGLISH_WORDS =
  /\b(hai|hain|ka|ki|ke|ko|se|mein|kya|kyun|kaise|chahiye|chaiye|karna|karo|kar|karein|kab|kal|aaj|parso|nahi|nahin|nhi|mujhe|mera|meri|mere|hum|aap|aapka|haan|ji|baje|bhej|bhejo|bhejiye|batao|bataiye|dijiye|kitni|kitna|kitne|kahan|raha|rahi|hoon|tha|thi|namaste|bahut|liye|saath|milega|jeena|jaan|dard|bukhar)\b/i;
/** Everyday words that show a sentence is English. A name, a date or a code is not enough to switch. */
const ENGLISH_WORDS = /\b(i|is|are|am|was|my|me|you|your|the|a|an|to|for|of|on|at|in|can|could|please|what|when|where|how|need|want|have|has|do|does|not|with|this|that|it|hello|thanks|thank|yes)\b/i;

/** Replies in the language of the message. A message that does not show a language keeps the patient's last one. */
export function detectLanguage(text: string, previous: Language): Language {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (HINGLISH_WORDS.test(text)) return 'hinglish';
  return ENGLISH_WORDS.test(text) && text.trim().split(/\s+/).length >= 3 ? 'en' : previous;
}

export function sameIstDay(a: Date, b: Date): boolean {
  const [x, y] = [toIst(a), toIst(b)];
  return x.year === y.year && x.month === y.month && x.day === y.day;
}
