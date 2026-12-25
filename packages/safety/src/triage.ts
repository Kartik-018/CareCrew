import { clinicalTopics, type ClinicalTopic } from './clinical-question';
import { Concept, tokenize, typedWords } from './text';

export interface Triage {
  /** Only `automatic` messages may be answered without a person. */
  route: 'automatic' | 'clinical' | 'person';
  /** True when the message also asks for something the front office can do, such as a booking. */
  administrative: boolean;
  topics: ClinicalTopic[];
  /** Words the front office does not recognise. Shown to staff as the reason they got the message. */
  unexplained: string[];
}

const c = (...phrases: string[]) => new Concept(...phrases);

/** Requests the front office can handle. */
const request = c(
  'appointment*|apointment*|appoint|booking|book|cancel*|reschedule*|postpone|slot|slots|token|timing|timings|schedule|available|availability|visit',
  'fees|fee|price|prices|rate|rates|cost|charge|charges|kharcha|package|packages|payment|pay|paid|bill|invoice|receipt|upi|gpay|paytm|card|cash|refund|discount|due|dues',
  'status|address|location|map|directions|parking|wheelchair|insurance|cashless|tpa|claim|mediclaim|email|whatsapp|website|number|contact',
  'report|reports|result|results|sample|vaccination|vaccine|registration|form|consent|documents|ultrasound|sonography|xray|mri|ecg|scan|test|tests|checkup',
  'ki jagah|bajay|bajaye',
  'time|samay de|do|dijiye|chahiye|milega|badal',
  'lift|building|floor|toilet|washroom|entrance|maps',
  'opening time|times|timing|timings|hours',
  'open|closed|close|khula|khuli|khulta|band|holiday|sunday|hours',
  'stop|unsubscribe|confirm*|waitlist|reminder|reminders',
  'waiting list',
  'service|services',
  'doctor|dr|specialist|dermatologist|physiotherapy|physiotherapist|dentist|gynaecologist|gynecologist|paediatrician|pediatrician|cardiologist|orthopaedic|ent|physician|dental',
  'skin|eye|heart|child|kidney|bone doctor|specialist|clinic|checkup',
  'bachchon|bachcho|bachche|bacchon ke|ka doctor',
  'dil|haddi|aankh|daant ke|ka doctor',
  'बच्चों|बच्चे|दिल|हड्डी|आंख|दांत|त्वचा|स्किन के|का|की डॉक्टर',
  'स्किन|हार्ट|जनरल डॉक्टर',
  'milna|milne|dikhana|dikhane|kitne|kitna|kitni|kab|kahan|kaun',
  'अपॉइंटमेंट|बुक|कैंसिल|फीस|रेट|कीमत|पता|समय|रिपोर्ट|भुगतान|बीमा|खुला|बंद|डॉक्टर|कब|कितने|कितनी|कहां|मिलना|दिखाना',
);
/** Greetings and answers. They count only when the whole message is short and fully understood. */
const shortReply = c(
  'start|hi|hello|hey|namaste|namaskar|thanks|thank|shukriya|dhanyavad|ok|okay|yes|no|haan|han|nahi|nahin|ji|theek|thik|sure|great',
  'नमस्ते|धन्यवाद|शुक्रिया|हां|नहीं|जी|ठीक',
);
const replyFiller = c('hai|h|hain|sir|madam|maam|you|so|very|much|bahut|a|lot|please|doctor|है|बहुत');
const MAX_SHORT_REPLY_WORDS = 4;
/** A bare number answers a question we asked, such as a rating or a choice. */
const onlyNumber = /^\d{1,2}$/;

/** Ordinary words that carry no medical meaning in a front-office message. */
const everyday = c(
  'i|im|me|my|mine|we|us|our|you|your|he|she|his|her|it|its|they|them|this|that|these|those|a|an|the|and|or|but|if|so|also|too|please|pls|plz|kindly|sorry|sir|madam|maam|mam|bhai',
  'is|am|are|was|were|be|been|do|does|did|done|have|has|had|can|could|will|would|shall|should|may|want|need|like|wish|get|got|give|send|share|tell|show|know|ask|let|make|change|update|come|go|reach|see|meet|find|check|wait|waiting|waited|help|call|reply|accept|take|bring',
  'to|for|of|in|on|at|by|from|with|without|about|near|after|before|till|until|between|within|per|up|down|out|not|dont|cant|cannot|wont|any|some|all|one|two|three|first|second|next|last|new|old|same|other|another|more|less|much|many|only|again|late|early|soon|now|then|there|here|what|when|where|which|who|whom|why|how|home|full|body|checkup|test|tests|xray|x|ray|ecg|scan|mri|ultrasound|collection|delivery|fasting|consultation|follow|followup',
  'today|tomorrow|yesterday|morning|afternoon|evening|night|day|days|week|weeks|month|months|hour|hours|minute|minutes|am|pm|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|jan*|feb*|march|april|june|july|aug*|sep*|oct*|nov*|dec*',
  'main|mai|mujhe|mujhko|mera|meri|mere|hum|humein|hame|hamara|hamari|aap|ap|aapka|aapki|aapke|apka|apki|apni|apna|apne|uska|uski|unka|unki|yeh|ye|woh|wo|vo|yahan|wahan|ka|ki|ke|ko|se|me|mein|par|pe|tak|aur|ya|bhi|hi|to|toh|na|mat|kya|kaise|kaunsa|kaunsi|kaunse|konsa|konsi|jagah|google|extra|car|bike|credit|debit|aate|aati|kis|kisi|koi|kuch|sab|liye|wala|wali|wale|saath|baad|pehle|abhi|phir|sirf|bas',
  'hai|hain|h|hoon|hun|hu|ho|hoga|hogi|honge|tha|thi|the|raha|rahi|rahe|rha|rhi|kar|karo|karna|karni|karne|karwana|karwani|karwane|karta|karti|karte|karein|kare|kijiye|kiya|kardo|do|de|dena|dijiye|dedo|lena|leni|lene|lo|lu|chahiye|chaiye|sakta|sakti|sakte|jana|jaana|jaun|jaunga|aana|aunga|aaunga|aa|aaye|aayi|aaya|aayega|aayenge|paunga|paungi|bata|batao|bataiye|bhej|bhejo|bhejna|bhejiye|mil|mile|milega|milegi|milenge|milta|badal|badalna|badlo|baithte|baithti|bulaya|chalega|hota|hoti|rehta|rehti|rehte|chal|lagega|lagegi|lagta|sahab|saab',
  'aaj|kal|parso|subah|dopahar|shaam|sham|raat|baje|bje|din|hafte|mahine|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvaar|naam|name|age|umar|umra|saal|years|year|male|female|mother|father|mom|dad|mummy|papa|wife|husband|son|daughter|baby|bachcha|bachche|beta|beti|saas|patient|family|clinic|lab|hospital|staff|link|time|galat|wrong|spelling|copy|print|download|milna|ready|tayar|taiyar|good|afternoon',
  'मैं|मुझे|मेरा|मेरी|मेरे|हम|हमें|आप|आपका|आपकी|आपके|यह|ये|वह|वो|का|की|के|को|से|में|पर|तक|और|या|भी|ही|तो|क्या|कैसे|कौन|कौनसा|कोई|कुछ|लिए|साथ|बाद|पहले|है|हैं|हूं|हो|होगा|था|थी|थे|रहा|रही|रहे|कर|करना|करनी|दो|दीजिए|दें|लेना|चाहिए|सकता|सकती|सकते|आज|कल|परसों|सुबह|दोपहर|शाम|रात|बजे|दिन|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|नाम|उम्र|क्लिनिक|लिंक|भेज|भेजो|भेजिए|मिल|मिलेगी|मिलेगा|सकता|बैठते|तैयार|जांच|व्हाट्सएप',
);
/** Words such as "blood" are ordinary only as part of a test name, never on their own. */
const testName = c(
  'blood|urine|stool|khoon|sugar test|tests|sample|report|reports',
  'blood|urine|stool and|aur|or blood|urine|stool',
  'khoon|khun|peshab ki|ka janch|jaanch|test|report|sample',
  'खून|पेशाब की|का जांच|टेस्ट|रिपोर्ट|सैंपल',
);

/**
 * Decides who answers a message that is not an emergency. The default is a person: a message is answered
 * automatically only if it asks for something the front office does and every word is recognised.
 */
export function triageMessage(text: string, knownNames: readonly string[] = []): Triage {
  const tokens = tokenize(text);
  const names = new Set(knownNames.flatMap((name) => tokenize(name)));
  const explained = new Set<number>();
  for (const { start, end } of [...request.find(tokens), ...shortReply.find(tokens), ...everyday.find(tokens), ...testName.find(tokens)]) {
    for (let index = start; index <= end; index++) explained.add(index);
  }
  const unexplained = typedWords(text).filter((_, index) => {
    const token = tokens[index] ?? '';
    return !explained.has(index) && !names.has(token) && !/^\d+(am|pm|st|nd|rd|th)?$/.test(token);
  });
  const isReply =
    tokens.length <= MAX_SHORT_REPLY_WORDS &&
    ((shortReply.isIn(tokens) && tokens.every((token) => shortReply.isIn([token]) || replyFiller.isIn([token]))) || (tokens.length === 1 && onlyNumber.test(tokens[0] ?? '')));
  const administrative = isReply || request.isIn(tokens);
  const topics = clinicalTopics(text);

  if (topics.length > 0) return { route: 'clinical', administrative, topics, unexplained };
  const automatic = administrative && unexplained.length === 0;
  return { route: automatic ? 'automatic' : 'person', administrative, topics, unexplained };
}
