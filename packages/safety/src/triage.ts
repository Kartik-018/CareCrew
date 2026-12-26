import { needOfTest, topicsIn, type ClinicalTopic } from './clinical-question';
import { Concept, NOT, readEmoji, tokenize, typedWords } from './text';
import { disease, inEnglish, judgement, labValue, medicineWord, symptom } from './vocabulary';

export interface Triage {
  /** Only `automatic` messages may be answered without a person. */
  route: 'automatic' | 'clinical' | 'person';
  /** True when the message also asks for something the front office can do, such as a booking. */
  administrative: boolean;
  topics: ClinicalTopic[];
  /** How many words the message has. */
  words: number;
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
  'time|samay|date|timing change|shift|badal*',
  'change|shift time|date|timing',
  'change|shift the|my|our time|date|timing',
  'समय|टाइम|तारीख बदल*',
  'lift|building|floor|toilet|washroom|entrance|maps',
  'opening time|times|timing|timings|hours',
  'open|closed|close|khula|khuli|khulta|band|holiday|sunday|hours',
  'confirm*|waitlist|reminder|reminders',
  'waiting list',
  'sabse jaldi|pehle|pehla|pehli ka|wala|wali|kaunsa|konsa|kab|slot|appointment',
  'earliest|soonest slot|slots|appointment|time|available',
  'female|lady|ladies|male|gents|mahila doctor|doctors|dr|specialist',
  'महिला|लेडी डॉक्टर',
  'skin|eye|heart|child|bone|ent|teeth|bachchon wale|wala|waale doctor',
  'dil|haddi|aankh|daant|skin wale|wala|waale specialist',
  'link|links|otp|code|website|page|app',
  'nahi|nahin|nhi aa paunga|paungi|sakta|sakti|sakunga|paya|payi',
  'nahi|nahin|nhi aaunga|aaungi|aunga|aungi',
  'late hounga|hungi|aaunga|aaungi|ho|aunga|aungi',
  'min|mins|minute|minutes late',
  'be|running late',
  'aa raha|rahi|gaya|gayi hoon|hun|hu',
  'unable to come|make|attend',
  'नहीं|नही आ सकता|सकती|पाऊंगा|पाऊंगी',
  'नहीं|नही आऊंगा|आऊंगी',
  'लिंक|फॉर्म|वेबसाइट|ओटीपी|पेमेंट',
  'service|services',
  'doctor|dr|specialist|dermatologist|physiotherapy|physiotherapist|dentist|gynaecologist|gynecologist|paediatrician|pediatrician|cardiologist|orthopaedic|ent|physician|dental',
  'skin|eye|heart|child|kidney|bone doctor|specialist|clinic|checkup',
  'bachchon|bachcho|bachche|bacchon ke|ka doctor',
  'dil|haddi|aankh|daant ke|ka doctor',
  'बच्चों|बच्चे|दिल|हड्डी|आंख|दांत|त्वचा|स्किन के|का|की डॉक्टर',
  'स्किन|हार्ट|जनरल डॉक्टर',
  'general doctor|dr|clinic|physician',
  'पार्किंग|एड्रेस|लोकेशन|टाइमिंग|पेमेंट|बिल|पैकेज|अल्ट्रासाउंड|एक्सरे|ईसीजी|सैंपल|नंबर',
  'where is|are',
  'how to|do reach|come|get',
  'kaise aana|aaye|aaun|pahunche|pahunchu|pahunchein|jana',
  'talk|speak to',
  'baat karni|karna|karo|karwa|karwao|karao|kare|karein',
  'बात करनी|करना|करो|कराओ|करें',
  'call me|back|karo|kare|karein|kijiye|karna',
  'hindi|english mein|me|please',
  'in hindi|english|hinglish',
  'हिंदी|अंग्रेजी में',
  'to|i|we bring|carry',
  'kya|saath|lekar lana|laana|laye|aana|aaye',
  'chalega|chalta|accept|accepted',
  'list|policy|sample|samples|collection|doctors|fasting',
  'milna|milne|dikhana|dikhane|kitne|kitna|kitni|kab|kahan|kaun',
  'अपॉइंटमेंट|बुक|कैंसिल|फीस|रेट|कीमत|पता|समय|रिपोर्ट|भुगतान|बीमा|खुला|बंद|डॉक्टर|कब|कितने|कितनी|कहां|मिलना|दिखाना',
);
/** "I can't come" and "make it 7 pm" are about a visit only when the sender or a time is named. "She is not coming back to us" is not. */
const notComing = c('cant|cannot|wont|not come|make|attend|coming');
const sender = c('i|we|main|mai|hum');
const newTime = c('change|shift|move it|this|to|my|the', 'actually|please|pls|rather|you make it');
const time = c(
  'today|tomorrow|tonight|aaj|kal|parso|morning|evening|afternoon|subah|shaam|sham|dopahar|baje|am|pm|appointment|booking|visit|slot',
  'monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun',
);
const isAboutVisit = (tokens: readonly string[]) => {
  const hasTime = time.isIn(tokens) || tokens.some((token) => /^\d{1,2}(am|pm)$/.test(token));
  return (notComing.isIn(tokens) && (hasTime || sender.isIn(tokens))) || (newTime.isIn(tokens) && hasTime);
};

const stopWord = c('stop|unsubscribe|स्टॉप');
const aboutMessages = c('messag*|msg|msgs|sms|sending|texting|spam*|whatsapp|unsubscribe', 'मैसेज');
/** "Make it stop", "it won't stop" and "can I stop now" are about pain, bleeding or a medicine. */
const stopOfSomethingElse = c('it|this|that stop', `${NOT} stop`, 'i|we|main|he|she stop', 'when|how|does|will to|will|does|it stop');

/** True when a patient asks us to stop writing. A wrong yes would leave somebody who needs help without an answer. */
export const isStopRequest = (text: string): boolean => asksToStop(tokenize(text));
const asksToStop = (tokens: readonly string[]) => stopWord.isIn(tokens) && (aboutMessages.isIn(tokens) || !stopOfSomethingElse.isIn(tokens));

/** Greetings and answers. They count only when the whole message is short and fully understood. */
const shortReply = c(
  'start|hi|hello|hey|namaste|namaskar|thanks|thank|thankyou|thanku|thnx|thx|ty|shukriya|dhanyavad|dhanyawad|ok|okay|accha|acha|yes|yeah|yep|no|haan|han|haa|nahi|nahin|ji|theek|thik|sure|great|done|perfect|noted|bye|goodbye|alvida|welcome',
  'good morning|afternoon|evening|night|day|bye',
  'hmm|hm|k|kk|okk|okie',
  'koi hai|h',
  'anyone|anybody there|here',
  'नमस्ते|नमस्कार|धन्यवाद|शुक्रिया|हां|नहीं|जी|ठीक|अच्छा|बाय',
);
const replyFiller = c('hai|h|hain|sir|madam|maam|you|so|very|much|bahut|a|lot|please|doctor|है|बहुत');
const MAX_SHORT_REPLY_WORDS = 4;
/** A bare number answers a question we asked, such as a rating or a choice. */
const onlyNumber = /^\d{1,2}$/;

/** Ordinary words that carry no medical meaning in a front-office message. */
const everyday = c(
  'i|im|me|my|mine|we|us|our|you|your|he|she|his|her|it|its|they|them|this|that|these|those|a|an|the|and|or|but|if|so|also|too|please|pls|plz|kindly|sorry|sir|madam|maam|mam|bhai',
  'is|am|are|was|were|be|been|do|does|did|done|have|has|had|can|could|will|would|shall|should|may|want|need|like|wish|get|got|give|send|share|tell|show|know|ask|let|make|change|update|come|go|reach|see|meet|find|check|wait|waiting|waited|help|call|reply|accept|take|bring',
  'gaya|gayi|gaye|gya|gyi|gai|diya|diye|mili|mila|min|mins|back|missed|branch|free|queue|long|own|instead|log|khule',
  'ek|teen|inme|inmein|inmen|none|these|pehla|pehli|dusra|dusri|dusre|doosra|doosri|teesra|teesri|third|option|options|different|actually|rather|move|shift|costly|expensive|mehenga|mehnga|mahanga|sasta',
  'एक|तीन|बदलना|बदलनी|बदलें|पहला|पहली|दूसरा|दूसरी|तीसरा|कोई|और',
  'hounga|hungi|thoda|thodi|maine|humne|already|otp|code|page|website|khul|khula|bhar|submit|message|messages|hui|hua|agar|paya|payi|wapas|mat|working|coming|attend|unable|sakunga|chuka|chuki|liya|leave|chutti|date|kids|logon|logo|dila|dilwa|dilao|daal|dal|wale|waale|patients|before|gpay|fail|traffic|network|metro',
  'नहीं|नही|मत|काम|दस|देर|पैसे|पैसा|बुकिंग|फॉर्म|कोड|ओटीपी|वेबसाइट|आएंगे|आऊंगा|आऊंगी|पाऊंगा|पाऊंगी|चुका|चुकी|रसीद|कॉपी|हुई|हुआ',
  'गया|गई|गए|दिया|दिए|आ|मिली|मिला|मिनट|बदल|बदला|खुल',
  'to|for|of|in|on|at|by|from|with|without|about|near|after|before|till|until|between|within|per|up|down|out|not|dont|cant|cannot|wont|any|some|all|one|two|three|first|second|next|last|new|old|same|other|another|more|less|much|many|only|again|late|early|soon|now|then|there|here|what|when|where|which|who|whom|why|how|home|full|body|checkup|test|tests|xray|x|ray|ecg|scan|mri|ultrasound|collection|delivery|fasting|consultation|follow|followup',
  'list|policy|rules|online|offer|provide|documents|papers|bring|carry|speak|talk|someone|anyone|person|human|receptionist|reception|manager|phone|mobile|number|contact|hindi|english|hinglish|doctors|required|needed|details|confirmed|cancelled|which',
  'baat|karu|karun|karoon|zaroori|zaruri|jaruri|paisa|paise|katega|katenge|lana|laana|laye|lekar|leke|likh|likho|likhna|likhein|collect|samples|ghar|bete|bacche|bacchi|bachchi|bacha|bachi|bachon|khulte|baithenge|ayenge|aenge|milenge|pahunche|pahunchu|pahunchein|aaun|kaun|kyun|apko|unse|karao|karwao|karwa|haan',
  'today|tomorrow|yesterday|morning|afternoon|evening|night|day|days|week|weeks|month|months|hour|hours|minute|minutes|am|pm|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|jan*|feb*|march|april|june|july|aug*|sep*|oct*|nov*|dec*',
  'main|mai|mujhe|mujhko|mera|meri|mere|hum|humein|hame|hamara|hamari|aap|ap|aapka|aapki|aapke|apka|apki|apni|apna|apne|uska|uski|unka|unki|yeh|ye|woh|wo|vo|yahan|wahan|ka|ki|ke|ko|se|me|mein|par|pe|tak|aur|ya|bhi|hi|to|toh|na|mat|kya|kaise|kaunsa|kaunsi|kaunse|konsa|konsi|jagah|google|extra|car|bike|credit|debit|aate|aati|kis|kisi|koi|kuch|sab|liye|wala|wali|wale|saath|baad|pehle|abhi|phir|sirf|bas',
  'hai|hain|h|hoon|hun|hu|ho|hoga|hogi|honge|tha|thi|the|raha|rahi|rahe|rha|rhi|kar|karo|karna|karni|karne|karwana|karwani|karwane|karta|karti|karte|karein|kare|kijiye|kiya|kardo|karana|karani|dono|both|do|de|dena|dijiye|dedo|lena|leni|lene|lo|lu|chahiye|chaiye|sakta|sakti|sakte|jana|jaana|jaun|jaunga|aana|aunga|aaunga|aa|aaye|aayi|aaya|aayega|aayenge|paunga|paungi|bata|batao|bataiye|bhej|bhejo|bhejna|bhejiye|mil|mile|milega|milegi|milenge|milta|badal|badalna|badlo|baithte|baithti|bulaya|chalega|hota|hoti|rehta|rehti|rehte|chal|lagega|lagegi|lagta|sahab|saab',
  'aaj|kal|parso|subah|dopahar|shaam|sham|raat|baje|bje|din|hafte|mahine|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar|itvaar|naam|name|age|umar|umra|saal|years|year|male|female|complete|mother|father|mom|dad|mummy|papa|wife|husband|son|daughter|baby|bachcha|bachche|beta|beti|saas|patient|family|clinic|lab|hospital|staff|link|time|galat|wrong|spelling|copy|print|download|milna|ready|tayar|taiyar|good|afternoon',
  'मैं|मुझे|मेरा|मेरी|मेरे|हम|हमें|आप|आपका|आपकी|आपके|यह|ये|वह|वो|का|की|के|को|से|में|पर|तक|और|या|भी|ही|तो|क्या|कैसे|कौन|कौनसा|कोई|कुछ|लिए|साथ|बाद|पहले|है|हैं|हूं|हो|होगा|था|थी|थे|रहा|रही|रहे|कर|करना|करनी|दो|दीजिए|दें|लेना|चाहिए|सकता|सकती|सकते|आज|कल|परसों|सुबह|दोपहर|शाम|रात|बजे|दिन|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|नाम|उम्र|क्लिनिक|लिंक|भेज|भेजो|भेजिए|मिल|मिलेगी|मिलेगा|सकता|बैठते|तैयार|जांच|व्हाट्सएप|मिलेंगे|आएंगे|आते|बैठेंगे|खुलता|खुलते|खुली|घर|लिस्ट|ऑनलाइन|बात|करें|करो|कराओ|लाना|लेकर|हिंदी|अंग्रेजी|बेटे|बेटी|बच्चे|बच्ची|कहां|कैसे|आना|हमारा|हमारी|जाना',
);
/** Words such as "blood" are ordinary only as part of a test name, never on their own. */
const testName = c(
  'blood|urine|stool|khoon|sugar test|tests|sample|report|reports',
  'blood|urine|stool and|aur|or blood|urine|stool',
  'khoon|khun|peshab ki|ka janch|jaanch|test|report|sample',
  'खून|पेशाब की|का जांच|टेस्ट|रिपोर्ट|सैंपल',
);

/** Takes the place of a word that belongs to the name of a department, a test or a package. */
const OFFER = '_';
const joiner = c('ka|ki|ke|का|की|के');
const testWord = c('test|tests|profile|package|packages|scan|checkup|panel|screening');
/** "Thyroid price" and "thyroid karwana hai" are about the test, even without the word "test". */
const haveItDone = c('karwana|karwani|karana|karani|करवाना|करवानी');
/** All that a wish such as "mujhe kal CBC karwana hai" may hold. "Kyun" or "zaroori" would make it a medical question. */
const wishWord = c('karwana|karwani|karana|karani|mujhe|mujhko|hume|humein|hame|main|ka|ki|ke|aur|and|dono|both|today|tomorrow|aaj|kal|parso|subah|shaam|sham|dopahar|करवाना|करवानी|मुझे|हमें|का|की|और|आज|कल');
const price = c('price|prices|rate|rates|cost|charge|charges|fees', 'कीमत|रेट|खर्चा');
const both = c('dono|both|दोनों');
const and = c('aur|and|ya|or|plus|और|या');
const isHealthWord = (token: string) => [symptom, disease, medicineWord, labValue].some((concept) => concept.isIn([token]));
/** "Complete blood count (CBC)" has two names. */
const namesIn = (title: string) => title.split(/[(),/;]/).map(tokenize).filter((words) => words.length > 0);

/**
 * Hides the clinic's own names for what it offers, because they can hold a health word: "General Medicine", "Thyroid test".
 * "Thyroid" alone is never hidden. It needs the word "test", "price" or similar next to it, or another test: "thyroid and CBC price".
 */
function hideOffers(message: readonly string[], offers: readonly string[]): string[] {
  const tokens = inEnglish(message);
  const hidden = [...message];
  const isAt = (concept: Concept, index: number) => concept.isIn([tokens[index] ?? '']);
  const isJoiner = (index: number) => isAt(joiner, index);
  const names = offers.flatMap(namesIn);
  // The second time, "thyroid" in "thyroid and CBC price" is next to a name that is known by now.
  for (const words of [...names, ...names]) {
    const own = words.filter((word) => !testWord.isIn([word]));
    if (own.length === 0) continue;
    const needsTestWord = own.some(isHealthWord) && (words.length === 1 || own.length < words.length);
    for (const start of tokens.keys()) {
      let next = start;
      const isNamed = own.every((word, index) => {
        if (index > 0 && tokens[next] !== word && isJoiner(next)) next++;
        return tokens[next++] === word;
      });
      if (!isNamed) continue;
      let after = next;
      while (isJoiner(after) || isAt(both, after)) after++;
      const hasTestWord = isAt(testWord, after);
      const isTest = hasTestWord || isAt(price, after) || isAt(haveItDone, after) || (isAt(and, next) && hidden[next + 1] === OFFER);
      if (needsTestWord && !isTest) continue;
      hidden.fill(OFFER, start, hasTestWord ? after + 1 : next);
    }
  }
  return hidden;
}

/**
 * Decides who answers a message that is not an emergency. The default is a person: a message is answered
 * automatically only if it asks for something the front office does and every word is recognised.
 * `offers` are the names of the clinic's departments, tests and packages. They count as known words only when
 * nothing else in the message is unclear, medical or a judgement, so "my thyroid test is high" still goes to a doctor.
 */
export function triageMessage(message: string, knownNames: readonly string[] = [], offers: readonly string[] = []): Triage {
  const text = readEmoji(message);
  const tokens = tokenize(text);
  const plain = triageWords(text, tokens, knownNames);
  if (plain.route === 'automatic') return plain;
  // A question about a result or a treatment, or a value such as "250", is medical whatever the test is called.
  if (plain.topics.some((topic) => topic === 'result' || topic === 'treatment') || (plain.topics.length > 0 && tokens.some((token) => /\d/.test(token)))) return plain;
  const hidden = hideOffers(tokens, offers);
  if (!hidden.includes(OFFER) || judgement.isIn(hidden)) return plain;
  if (needOfTest.isIn(hidden)) return { ...plain, route: 'clinical', topics: [...plain.topics, 'treatment'] };
  const known = triageWords(text, hidden, knownNames);
  return known.route === 'automatic' ? known : plain;
}

function triageWords(text: string, tokens: readonly string[], knownNames: readonly string[]): Triage {
  const names = new Set(knownNames.flatMap((name) => tokenize(name)));
  const explained = new Set<number>();
  const wantsNoMessages = asksToStop(tokens);
  for (const { start, end } of [...request.find(tokens), ...(wantsNoMessages ? stopWord.find(tokens) : []), ...shortReply.find(tokens), ...everyday.find(tokens), ...testName.find(tokens)]) {
    for (let index = start; index <= end; index++) explained.add(index);
  }
  const unexplained = typedWords(text).filter((_, index) => {
    const token = tokens[index] ?? '';
    return !explained.has(index) && token !== OFFER && !names.has(token) && !/^\d+(am|pm|st|nd|rd|th)?$/.test(token);
  });
  const polite = new Set([...shortReply.find(tokens), ...replyFiller.find(tokens)].flatMap(({ start, end }) => Array.from({ length: end - start + 1 }, (_, offset) => start + offset)));
  const isReply = tokens.length <= MAX_SHORT_REPLY_WORDS && ((shortReply.isIn(tokens) && polite.size === tokens.length) || (tokens.length === 1 && onlyNumber.test(tokens[0] ?? '')));
  const wantsIt = haveItDone.isIn(tokens);
  /** Only the name of a department or a test, such as the answer to "Which doctor would you like to see?", or "CBC karwana hai". */
  const isOffer = tokens.includes(OFFER) && tokens.every((token, index) => token === OFFER || polite.has(index) || (wantsIt && wishWord.isIn([token])));
  const administrative = isReply || isOffer || wantsNoMessages || request.isIn(tokens) || isAboutVisit(tokens);
  const topics = topicsIn(tokens);
  // "Stop messaging me, you people" is a clear wish, whatever else it says.
  if (wantsNoMessages && aboutMessages.isIn(tokens)) unexplained.length = 0;

  const words = tokens.length;
  if (topics.length > 0) return { route: 'clinical', administrative, topics, words, unexplained };
  const automatic = administrative && unexplained.length === 0;
  return { route: automatic ? 'automatic' : 'person', administrative, topics, words, unexplained };
}
