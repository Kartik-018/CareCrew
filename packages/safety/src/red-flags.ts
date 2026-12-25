import { Concept, tokenize } from './text';

export const RED_FLAG_CATEGORIES = [
  'chest_pain',
  'breathing',
  'unconscious',
  'stroke',
  'bleeding',
  'seizure',
  'poisoning',
  'allergy',
  'pregnancy',
  'newborn_fever',
  'serious_injury',
  'other_urgent',
  'self_harm',
] as const;
export type RedFlagCategory = (typeof RED_FLAG_CATEGORIES)[number];

export interface ScreenResult {
  /** `gentle` is a settled past event: staff are told, but the patient gets no emergency reply. */
  level: 'emergency' | 'gentle' | 'none';
  categories: RedFlagCategory[];
}

const c = (...phrases: string[]) => new Concept(...phrases);
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index).join('|');

const NOT = 'not|no|cant|cannot|unable|dont|doesnt|isnt|wont|nahi|nahin|nahe|nhi|nai|नहीं|नही';
const not = c(NOT);

const chest = c('chest|seene|seena|sine|sina|chhati|chati|chhaati', 'सीने|सीना|छाती|चेस्ट');
const heart = c('heart|dil|दिल');
const pain = c(
  'pain*|hurt*|ache*|aching|dard|darad|dukh*|takleef|taklif|tight*|heavy|heaviness|pressure|burning|jalan|bhari|dabav|discomfort|uneas*|jakad*|bojh|squeez*|crush*',
  'बोझ|दर्द|तकलीफ|भारी|दबाव|जलन|जकड़*|पेन',
);
const armOrJaw = c('arm|jaw|shoulder|haath|kandhe|kandha|jabda|jabde|हाथ|कंधे|जबड़े');
const sweating = c('sweat*|pasina|paseena|pasine|paseene|पसीना|पसीने');
const dizzy = c('dizz*|chakkar|giddy|giddiness|चक्कर');
const heartbeat = c('heartbeat|palpitation*|dhadkan|dhadkane|धड़कन|pulse');
const abnormalBeat = c('tez|fast|irregular|racing|ruk*|band|slow|high|low|bahut|तेज|dizz*|chakkar');
const heartAttack = c('heart attack|atack|attak',
  'attack|atack aaya|aya|aa|ho', 'cardiac arrest', 'dil ka daura|dora|daora', 'दिल का दौरा', 'हार्ट अटैक|अटैक');

const breath = c('breath|breathe|breathing|saans|sans|saansen|saanse|swas', 'सांस*|श्वास');
const breathTrouble = c(
  `trouble|difficult*|problem|hard|struggl*|${NOT}`,
  'takleef|taklif|dikkat|diqqat|dikat|pareshani|mushkil|phool*|phul*|fool*|ruk*|atak*|band|ukhad*|fast|tez',
  'तकलीफ|दिक्कत|परेशानी|मुश्किल|फूल*|रुक*|अटक*|उखड़*|तेज',
);
const oxygen = c('oxygen|spo2|ऑक्सीजन');
const lowOxygen = c('low|kam|gir*|drop*|कम', numbers(50, 93));
const throat = c('throat|gala|gale|गला|गले');
const stuck = c('band|clos*|stuck|atak*|phas*|fas*|अटक*|फंस*');
const breathPhrases = c(
  'breathless*|gasping|suffocat*|choking|choked|respirat*',
  'asthma attack|atack',
  'throat closing|closed',
  'saans|sans atak*|atki|ukhad*',
  'short|shortness|out of breath',
  'dam|dum ghut*',
  'दम घुट*',
  'saas nahi|nhi|nahin aa|aati|le',
  'saas lene|phool*|phul*|ruk*',
  'turning|turned|going|lips|face blue',
  'neela|nila|neele pad*|ho',
  'नीला|नीले पड़*|हो',
);

const unconscious = c(
  'unconscious*|unresponsive|faint*|blackout|collapse|collapsed|behosh*',
  'passed|blacked out',
  'not|wont|cant waking|wake',
  'lost consciousness',
  'be hosh',
  `jaag|jag|uth ${NOT}`,
  'aankho|aankhon|ankhon ke aage|samne andhera',
  'eyes rolled|rolling',
  'जाग|उठ नहीं',
  'बेहोश*',
);
const awareness = c('hosh|होश|conscious');
const fell = c('fell', 'gir gaya|gayi|gaye|gya|gyi|pada|padi|pade', 'गिर गया|गई|गए|पड़ा|पड़ी');
const cannotRise = c(`uth ${NOT}`, `${NOT} uth`, 'not getting|get up', 'cant|cannot get up', 'उठ नहीं');
const person = c(
  'he|she|father|mother|papa|mummy|maa|dada|dadaji|dadi|dadiji|nana|nanaji|nani|naniji|pitaji|mataji|uncle|aunty|husband|wife|son|daughter|baby|child|beta|beti|patient|woh|wo',
  'पापा|मम्मी|मां|दादा|दादी|नाना|नानी|बेटा|बेटी|पति|पत्नी|वो|वह',
);
const eyes = c('eye|eyes|aankh*|ankh*|आंख*');
const opening = c('open|opening|khol*|khul*|खोल*|खुल*');
const noResponse = c('not responding|respond', `respond|response|jawab ${NOT}`, 'जवाब नहीं');

const strokePhrases = c('stroke|paralysis|paralysed|paralyzed|paralytic|lakwa|lakva|laqwa|slurr*|droop*|ladkhad*|larkhad*', 'लड़खड़ा*', 'लकवा|पैरालिसिस|स्ट्रोक');
const sudden = c('sudden*|achanak|ekdum|अचानक');
const lossOfFunction = c(
  'weak*|numb*|kamzor*|kamjor*',
  'cant|cannot speak|talk|see|move|walk',
  `bol|hil|dikh|chal ${NOT}`,
  'sunn pad*|ho',
  'कमज़ोर*|सुन्न',
  'बोल|हिल|दिख|चल नहीं',
  'not working|moving',
  'kaam|kam nahi',
  'काम नहीं',
);
const limb = c('haath|hath|pair|paer|arm|arms|leg|legs|hand|hands|हाथ|पैर');
const numb = c('numb*', 'sunn pad*|ho', 'सुन्न');
const oneSide = c('one|left|right|ek side|taraf', 'half body', 'aadha|aadhi|adha sharir|badan|shareer', 'एक तरफ|साइड', 'आधा शरीर');
const face = c('face|mouth|muh|munh|mooh|chehra|मुंह|मुह|चेहरा');
const crooked = c('tedha|tedhi|teda|tera|crooked|latak*|टेढ़*|लटक*');

const blood = c('bleed*|blood|khoon|khun|खून|ब्लड|ब्लीडिंग');
const heavyBleed = c(
  `${NOT} stop|stopping|ruk*|band`,
  `ruk|band ${NOT}`,
  `ruk|band hi ${NOT}`,
  'नहीं|नही रुक*|बंद',
  'heavy|heavily|severe|severely|lots|profuse*',
  'a lot|too much',
  'beh|bah|behta|nikal raha|rha|rahi',
  'aa raha|rahi|rha',
  'aaya|aata|aati hai|h',
  'coming',
  'in stool|stools|urine|potty|motion|motions|spit',
  'बंद|रुक नहीं',
  'बह|निकल|आ रहा|रही',
);
const vomitOrCough = c('throw|throws|throwing|threw up', 'vomit*|cough*|ulti|ultiya*|khansi|khaansi|उल्टी|खांसी');
const muchBlood = c('bahut khoon|khun', 'bahut zyada|jyada|sara|saara khoon|khun', 'बहुत खून', 'बहुत ज्यादा खून');

const seizure = c(
  'jhaag|jhag|foaming|froth*|झाग',
  'akad gaya|gayi|gaye|rahi|raha',
  'kaanp|kanp raha|rahi|rahe',
  'aankhein|aankhen|ankhein upar',
  'अकड़ गया|गई',
  'कांप रहा|रही',
  'seizure*|convuls*',
  'having|had|got|getting fits',
  'having|had a fit',
  'fits aa|aaye|aa|aate|pad*',
  'daura|daure|dora|dore pad*|aa|aaya|aaye|aate|par*',
  'jhatke aa|aaye|aate|lag*',
  'दौरा|दौरे पड़*|आ|आया|आए|आते',
  'झटके आ|आए|आते|लग*',
);

const poison = c('poison*|overdos*|snakebite|zeher|zehar|zahar|zahr|jehar|jahar', 'over dose', 'ज़हर|ओवरडोज़|ओवरडोज');
const snake = c('snake|saanp|saap|sap|सांप');
const bite = c('bite|bit|bitten|kaat*|kat|काट*');
const toxic = c('chooha|chuha|chuhe|rat|machhar|mosquito|phenyl|phenol|acid|bleach|harpic|kerosene|pesticide|insecticide|detergent|keetnashak|battery|spray|repellent|liquid|sanitizer|sanitiser|thinner|petrol|diesel|paint|cleaner|फिनाइल|तेजाब|स्प्रे');
const swallowed = c(
  'swallow*|drank|drunk|ate|eaten|consumed|took|taken|nigal*',
  'pi|pee|kha liya|li|gaya|gayi|liye|lee',
  'पी|खा लिया|ली|लीं|गया|गई|लिए',
  'निगल*',
);
const pills = c('tablet*|pill*|goli|goliya*|medicine*|dawai*|dawa|dava|गोली|गोलियां|गोलियाँ|दवाई*|दवा');
const ateNow = c('swallow*|nigal*', 'kha liya|li|liye|gaya|gayi', 'खा लिया|ली|लीं|गया|गई');
const manyPills = c(numbers(5, 200));
const tooMany = c(
  'too many|much',
  'all the|my|his|her|of',
  'whole|full|entire|poori|puri|pura strip|patta|bottle',
  'by mistake',
  'galti se',
  'bahut sari|saari|zyada|jyada',
  'zyada|jyada',
  'बहुत सारी',
  'ज्यादा|ज़्यादा',
  'गलती से',
);

const anaphylaxis = c('anaphyla*', 'severe|serious|bad allerg*', 'allergic shock');
const airwayOrFace = c('throat|gala|gale|lip|lips|tongue|face|honth|hoth|hont|jeebh|jibh|zubaan|chehra', 'गला|गले|होंठ|जीभ|चेहरा');
const swelling = c('swell*|swollen|sooj*|suj*|सूज*');

const pregnant = c('delivery|labour|labor|miscarriage|prasav|डिलीवरी|प्रसव|pregnan*|garbhvati|garbhwati|garbhavati|garbhwti', 'pet se hoon|hu|hun|hai', 'गर्भवती|गर्भावस्था|प्रेग*');
const bleedingNow = c('bleed*|spotting|khoon|khun|खून|ब्लीडिंग', 'blood');
const severe = c('severe|sharp|unbearable|extreme|heavy|terrible|tez|bahut|zyada|jyada|तेज|तेज़|बहुत|ज्यादा');
const labour = c('labour|labor pain|pains', 'miscarriage', 'प्रसव पीड़ा');
const pregnancyDanger = c('pani|paani nikal*', 'water|waters broke|broken', 'baby not moving', 'bachcha|baccha hil nahi', 'pani nikal*', 'पानी निकल*');

const movement = c('movement*|moving|move|hil*|हिल*|मूवमेंट');

const injury = c(
  'accident|electrocut*|burnt|burned|drown*|stabbed|gunshot|knife|chaku|chaaku|चाकू',
  'electric shock',
  'fell from',
  'current|karant|bijli lag*',
  'jal gaya|gayi|gaye|gya',
  'chhat|chat|seedhi|seedhiyon se gir*',
  'doob gaya|gayi',
  'एक्सीडेंट|दुर्घटना',
  'करंट|बिजली लग*',
  'जल गया|गई|गए',
  'छत|सीढ़ियों से गिर*',
);
const collision = c('takkar|takar|crash|टक्कर');
const cutOff = c('kat gaya|gayi|gaye|gyi', 'cut off', 'deep cut|wound', 'cut is deep', 'कट गया|गई');
const head = c('head|sar|sir|सिर|सर');
const wound = c('injury|injured|hit|chot|phat|fat|phata|चोट|फट');

const newborn = c('newborn|navjaat|navjat|nawjaat|nawjat', 'new born', 'नवजात');
const babyOrAge = c('baby|infant|bachch*|bacch*|bach*|child|old|शिशु|बच्च*');
const fever = c('body garam|hot', 'fever*|bukhar|bukhaar|temperature|temp|बुखार');

const selfHarm = c(
  'suicid*|khudkushi|khudkhushi|atmahatya|aatmahatya',
  'kill|killing|hurt|hurting|harm|harming|cut|cutting myself',
  'end|ending|take|taking my life',
  'self harm',
  'end it all',
  'want|wanna to die',
  'wanna die',
  'wish i was|were dead',
  'better off dead',
  'no reason to live',
  'khud kushi',
  'marna chahta|chahti|chahte|hai',
  'mar jana|jaana|jaun|jaunga|jaungi',
  'jaan de|dena',
  'point|use in|of living',
  'tired of living|life',
  'jeene ki koi',
  'disappear forever',
  'जीने की कोई',
  'apni jaan',
  'end|ending everything',
  'if|when i was|were|am dead|gone',
  'nas|naas|kalai|wrist kaat*|kat*',
  'cut|slit my wrist|wrists',
  'hang myself',
  'phansi|phaansi|faansi|fansi',
  'नस काट*',
  'फांसी',
  'आत्महत्या|खुदकुशी',
  'मरना चाहता|चाहती|है',
  'मर जाना|जाऊं|जाऊंगा|जाऊंगी',
  'जान दे|देना',
  'अपनी जान',
);
const live = c('want to live', 'jeena|jina|jeene|jine|jiya|jee', 'जीना|जीने');
const life = c('life|zindagi|jindagi|ज़िंदगी');
const endIt = c('end|ending|khatam|khatm|khtm|खत्म|thak*|tired|थक*', 'not worth', 'tang aa*');
const oneself = c('khud|khudko|myself|खुद', 'apne aap|ap', 'अपने आप');
const finish = c('khatam|khatm|khtm|finish|खत्म');
const bloodSugar = c('sugar|glucose|शुगर');
const dangerousSugar = c(numbers(15, 59), numbers(400, 900));

/** Tests and measurements that contain a word such as "blood" but describe no bleeding. */
const neutral = c(
  'blood test|tests|report|reports|group|bank|sugar|sample|pressure|donation|work',
  'khoon|khun ki|ka janch|jaanch|test|report|sample',
  'खून की|का जांच|टेस्ट|रिपोर्ट|सैंपल',
  'by accident',
);

const past = c(
  'last|previous year|month',
  'year|years|month|months ago|back',
  'pichle|pichhle|pichhale saal|sal|mahine',
  'saal|sal|mahine pehle|pahle',
  'पिछले साल|महीने',
  'साल|महीने पहले',
);
const settled = c(
  'now|am|is|are|completely|all fine|ok|okay|good|well|better',
  'fine|ok|okay|good|well now',
  'ab theek|thik|teek|sahi',
  'अब ठीक|सही',
);
const happeningNow = c(
  'today|again|still|since|currently|aaj|abhi|phir|fir|dobara|kal|yesterday|आज|अभी|फिर|दोबारा|कल',
  'ho|aa|lag|pad raha|rahi|rahe|rha|rhi',
  'हो|आ|लग|पड़ रहा|रही|रहे',
  `${NOT} fine|ok|okay|good|well|better|theek|thik|sahi|ठीक`,
  `theek|thik|sahi|ठीक ${NOT}`,
);

type Span = { start: number; end: number };
type Rule = { category: RedFlagCategory; concepts: readonly Concept[]; within: number };

const near = (category: RedFlagCategory, within: number, ...concepts: Concept[]): Rule => ({ category, concepts, within });
const any = (category: RedFlagCategory, concept: Concept): Rule => ({ category, concepts: [concept], within: 0 });

const RULES: readonly Rule[] = [
  any('chest_pain', heartAttack),
  near('chest_pain', 6, chest, pain),
  near('chest_pain', 4, heart, pain),
  near('chest_pain', 8, armOrJaw, pain, sweating),
  near('chest_pain', 4, heartbeat, abnormalBeat),
  any('breathing', breathPhrases),
  near('breathing', 5, breath, breathTrouble),
  near('breathing', 5, oxygen, lowOxygen),
  near('breathing', 5, throat, stuck),
  any('unconscious', unconscious),
  near('unconscious', 3, awareness, not),
  near('unconscious', 6, fell, cannotRise),
  near('unconscious', 8, person, noResponse),
  near('unconscious', 4, person, cannotRise),
  near('unconscious', 4, eyes, opening, not),
  near('unconscious', 5, sudden, fell),
  near('unconscious', 8, sweating, dizzy),
  near('stroke', 8, fell, lossOfFunction),
  any('stroke', strokePhrases),
  near('stroke', 7, sudden, lossOfFunction),
  near('stroke', 6, oneSide, lossOfFunction),
  near('stroke', 4, limb, numb),
  near('stroke', 5, face, crooked),
  any('bleeding', muchBlood),
  near('bleeding', 5, blood, heavyBleed),
  near('bleeding', 3, blood, vomitOrCough),
  any('seizure', seizure),
  any('poisoning', poison),
  near('poisoning', 5, snake, bite),
  near('poisoning', 5, toxic, swallowed),
  near('poisoning', 8, pills, tooMany, swallowed),
  near('poisoning', 5, pills, manyPills, swallowed),
  near('poisoning', 3, manyPills, ateNow),
  any('allergy', anaphylaxis),
  near('allergy', 6, airwayOrFace, swelling),
  any('pregnancy', labour),
  near('pregnancy', 12, pregnant, bleedingNow),
  near('pregnancy', 12, pregnant, severe, pain),
  near('pregnancy', 12, pregnant, pregnancyDanger),
  near('pregnancy', 12, pregnant, movement, not),
  near('newborn_fever', 10, newborn, fever),
  any('serious_injury', injury),
  any('serious_injury', collision),
  any('serious_injury', cutOff),
  near('serious_injury', 4, head, wound),
  any('self_harm', selfHarm),
  near('self_harm', 4, live, not),
  near('self_harm', 4, life, endIt),
  near('self_harm', 4, oneself, finish),
  near('other_urgent', 3, bloodSugar, dangerousSugar),
];

/** Finds the first place where every concept of a rule appears close to the first one. */
function matchRule(rule: Rule, tokens: readonly string[]): Span[] {
  const [first, ...others] = rule.concepts.map((concept) => concept.find(tokens));
  if (!first || others.some((spans) => spans.length === 0)) return [];
  return first.filter((anchor) =>
    others.every((spans) =>
      spans.some((span) => span.start - anchor.end <= rule.within && anchor.start - span.end <= rule.within),
    ),
  );
}

const DAYS_PER_UNIT: readonly (readonly [Concept, number])[] = [
  [c('day|days|din|दिन'), 1],
  [c('week|weeks|hafte|hafta|हफ्ते|हफ्ता|सप्ताह'), 7],
  [c('month|months|mahine|mahina|महीने|महीना'), 30],
];
const NEWBORN_MAX_DAYS = 90;

/** "15 din ke bachche ko bukhar": a baby up to about three months old with a fever. */
function matchYoungBabyFever(tokens: readonly string[]): Span[] {
  const babies = babyOrAge.find(tokens);
  const fevers = fever.find(tokens);
  if (babies.length === 0 || fevers.length === 0) return [];
  const isNear = (spans: Span[], at: number, within: number) => spans.some((span) => Math.abs(span.start - at) <= within);
  return tokens.flatMap((token, index) => {
    const perUnit = DAYS_PER_UNIT.find(([unit]) => unit.isIn(tokens.slice(index + 1, index + 2)))?.[1];
    if (!/^\d{1,3}$/.test(token) || perUnit === undefined || Number(token) * perUnit > NEWBORN_MAX_DAYS) return [];
    return isNear(babies, index, 6) && isNear(fevers, index, 12) ? [{ start: index, end: index + 1 }] : [];
  });
}

/**
 * True only for one past event, described once, that the message then says is over.
 * Anything less clear stays an emergency.
 */
function isSettledPast(tokens: readonly string[], categories: ReadonlySet<RedFlagCategory>, spans: readonly Span[]): boolean {
  if (categories.size !== 1 || categories.has('self_harm') || happeningNow.isIn(tokens) || !past.isIn(tokens)) return false;
  const starts = spans.map((span) => span.start);
  const lastSettled = settled.find(tokens).at(-1);
  if (!lastSettled) return false;
  return Math.max(...starts) < lastSettled.start && Math.max(...starts) - Math.min(...starts) <= 3;
}

/** Screens the raw text of an incoming message. Uses rules only, and prefers a false alarm to a missed emergency. */
export function screenMessage(text: string): ScreenResult {
  const tokens = tokenize(text);
  for (const { start, end } of neutral.find(tokens)) tokens.fill('_', start, end + 1);

  const categories = new Set<RedFlagCategory>();
  const spans: Span[] = [];
  for (const rule of RULES) {
    const found = matchRule(rule, tokens);
    if (found.length > 0) categories.add(rule.category);
    for (const span of found) spans.push(span);
  }
  const babyFever = matchYoungBabyFever(tokens);
  if (babyFever.length > 0) categories.add('newborn_fever');
  for (const span of babyFever) spans.push(span);

  if (categories.size === 0) return { level: 'none', categories: [] };
  return { level: isSettledPast(tokens, categories, spans) ? 'gentle' : 'emergency', categories: [...categories] };
}
