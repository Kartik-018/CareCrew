import { Concept, findNear, NOT, tokenize, type Span } from './text';
import { hasMedicineName } from './vocabulary';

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

const not = c(NOT);

const chest = c('chest|seene|seena|sine|sina|chhati|chati|chhaati', 'सीने|सीना|छाती|चेस्ट');
const heart = c('heart|dil|दिल');
const pain = c(
  'pain*|hurt*|ache*|aching|dard|darad|dukh*|takleef|taklif|tight*|heavy|heaviness|pressure|burning|jalan|bhari|dabav|discomfort|uneas*|jakad*|bojh|squeez*|crush*',
  'chubh*|bechain*|ghabra*|weird|strange|ajeeb|clutch*|stabbing',
  'sitting|standing on',
  'बोझ|दर्द|तकलीफ|भारी|दबाव|जलन|जकड़*|पेन|चुभन|बेचैन*|घबरा*',
);
const armOrJaw = c('arm|jaw|shoulder|haath|kandhe|kandha|jabda|jabde|हाथ|कंधे|जबड़े');
const sweating = c('sweat*|pasina|paseena|pasine|paseene|पसीना|पसीने');
const dizzy = c('dizz*|chakkar|giddy|giddiness|चक्कर');
const coldSweat = c('cold sweat*', 'thanda|thande|thandi pasina|paseena|pasine|paseene', 'ठंडा|ठंडे पसीना|पसीने');
const leftSide = c('left|baayi|baayin|baye|bayi|ulte|ulti side|taraf|hand|haath', 'बाईं|बायीं तरफ|ओर');
const poundingHeart = c('racing|pounding|fluttering|skipping|dhadak*|tez|धड़क*|तेज');
const sinkingHeart = c('dil|heart ghabra*|baith*|doob*|dub*|sink*', 'दिल घबरा*|बैठ*|डूब*');
const heartbeat = c('heartbeat|palpitation*|dhadkan|dhadkane|धड़कन|pulse|nabz|nabj|नब्ज*');
const abnormalBeat = c(`tez|fast|irregular|racing|ruk*|band|slow|high|low|bahut|तेज|dizz*|chakkar|stop*|weak|gayab|रुक*|बंद|${NOT}`, numbers(20, 40), numbers(130, 250));
const heartAttack = c('heart attack|atack|attak',
  'attack|atack aaya|aya|aa|ho', 'cardiac arrest', 'dil ka daura|dora|daora', 'दिल का दौरा', 'हार्ट अटैक|अटैक');

const breath = c('breath|breathe|breathing|saans|sans|saansen|saanse|swas', 'सांस*|श्वास');
const breathTrouble = c(
  `trouble|difficult*|problem|hard|hardly|barely|labored|laboured|shallow|noisy|struggl*|whistl*|${NOT}`,
  'upar|neeche|niche|toot*|tut*|rok|seeti|siti|ghut*',
  'takleef|taklif|dikkat|diqqat|dikat|pareshani|mushkil|phool*|phul*|fool*|ruk*|atak*|band|ukhad*|fast|tez',
  'तकलीफ|दिक्कत|परेशानी|मुश्किल|फूल*|रुक*|अटक*|उखड़*|तेज',
);
const oxygen = c('oxygen|spo2|saturation|ऑक्सीजन');
const lowOxygen = c('low|kam|gir*|drop*|कम', numbers(50, 93));
const throat = c('throat|gala|gale|windpipe|गला|गले', 'food|wind pipe');
const stuck = c('band|clos*|stuck|atak*|phas*|fas*|अटक*|फंस*');
const breathPhrases = c(
  'breathless*|gasping|suffocat*|choking|choked|respirat*|wheez*',
  'enough air',
  `dam|dum ${NOT}`,
  'pasli|pasliya|pasliyan|pasliyaan chal*',
  'inhaler not|nahi',
  'दम नहीं',
  'पसली|पसलियां चल*',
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
  'not|wont|cant|cannot waking|wake|rouse',
  'unable to wake|rouse',
  'dher ho',
  'dropped|collapsed|lying on|to the|floor|ground',
  'zameen|jameen|farsh|floor par|pe pada|padi|pade|gir*|leta|leti|lete',
  'became|went blank',
  'जमीन|ज़मीन पर पड़ा|पड़ी|पड़े|गिर*',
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
  'amma|abba|ammi|abbu|bhai|bhaiya|behan|didi|grandma|grandmother|grandpa|grandfather|mom|mum|dad|daddy|brother|sister|friend|dost',
  'pati|patni|biwi|saas|sasur|chacha|chachi|mami|bua|kid|kids|toddler|infant|boy|girl|man|lady|him|usko|usne|unko|unhe|unka|unki|bachch*|bacch*|bete',
  'पापा|मम्मी|मां|दादा|दादी|नाना|नानी|बेटा|बेटी|बेटे|पति|पत्नी|वो|वह|भाई|बहन|बच्च*|उसे|उन्हें',
);
const young = c('baby|newborn|infant|toddler|kid|bachch*|bacch*|navjaat|navjat|शिशु|बच्च*|नवजात');
const drowsy = c('drows*|letharg*|listless|floppy|limp|sust|सुस्त');
const veryMuch = c('very|too|extremely|bahut|bohot|zyada|jyada|बहुत');
const confusion = c(
  'confused|confusion|disoriented|delirious|delirium|behki|behka|behke',
  'talk|talks|talking|speaking nonsense|gibberish|rubbish',
  'ulta|ulti seedha|sidha|seedhi|sidhi bol*|baat*|baatein',
);
const recognise = c('recognise|recognize|recognising|recognizing|pehchaan|pehchan|pahchan|pahchaan|पहचान');
const eyes = c('eye|eyes|aankh*|ankh*|आंख*');
const opening = c('open|opening|khol*|khul*|खोल*|खुल*');
const noResponse = c('not|isnt|doesnt|no responding|respond|reacting|react|response|moving', `respond|response|react|jawab ${NOT}`, `${NOT} jawab`, 'जवाब नहीं');

const strokePhrases = c('stroke|paralysis|paralysed|paralyzed|paralytic|lakwa|lakva|laqwa|slurr*|droop*|ladkhad*|larkhad*', 'लड़खड़ा*', 'लकवा|पैरालिसिस|स्ट्रोक');
const sudden = c('sudden*|achanak|ekdum|अचानक');
const lossOfFunction = c(
  'weak*|numb|numbness|kamzor*|kamjor*',
  'cant|cannot speak|talk|see|move|walk',
  `bol|hil|dikh|chal ${NOT}`,
  'sunn pad*|ho',
  'कमज़ोर*|सुन्न',
  'बोल|हिल|दिख|चल नहीं',
  'not working|moving',
  'kaam|kam nahi',
  'काम नहीं',
  'not lifting',
  'cant|cannot lift|raise',
);
const fallsSilent = c('bol|hil|khada|khadi|chal nahi|nhi raha|rahi|rahe|pa', 'बोल|हिल|चल नहीं रहा|रही|रहे|पा');
const limbFails = c(`uth|hil|kaam|kam ${NOT}`, `${NOT} uth|hil|kaam|kam`, 'not lifting|moving|working', 'cant|cannot lift|move|raise', 'उठ|हिल|काम नहीं');
const speech = c('zubaan|zaban|jubaan|jaban|awaaz|awaz|speech|आवाज*|जुबान|ज़बान');
const sightLost = c(
  'lost vision|sight|eyesight',
  'vision|sight lost|gone|loss',
  'loss of vision|sight',
  'dikhna|dikhai|dikhayi|dikh|roshni band|nahi|chali',
  'went|gone dark|black|blind',
  'andhera ho|chha*',
  'दिखना|दिखाई बंद|नहीं',
);
const headache = c('headache*|headpain|sirdard|sardard', 'head pain*|hurt*', 'sir|sar|sir mein|me|ka dard|darad', 'sir|sar dard|darad', 'सिर|सर दर्द', 'सिर|सर में दर्द');
const worstEver = c('worst|unbearable|thunder*|explod*|terrible|asahniya|asahniye|bardasht|sudden*|achanak|असहनीय|बर्दाश्त|अचानक', 'kabhi nahi');
const burstingHead = c('sir|sar|head phat*|fat*|burst*');
const stiffNeck = c('stiff neck', 'neck stiff*|is stiff*', 'gardan akad*|jakad*|akdi*|nahi', 'गर्दन अकड़*|जकड़*');
const limb = c('haath|hath|pair|paer|arm|arms|leg|legs|hand|hands|हाथ|पैर');
const numb = c('numb|numbness', 'sunn pad*|ho', 'सुन्न');
const oneSide = c('one|left|right|ek side|taraf', 'half body', 'aadha|aadhi|adha sharir|badan|shareer', 'एक तरफ|साइड', 'आधा शरीर');
const face = c('face|mouth|muh|munh|mooh|chehra|मुंह|मुह|चेहरा');
const crooked = c('ek taraf|side ho|chala|khinch*', 'tedha|tedhi|teda|tera|crooked|latak*|टेढ़*|लटक*');

const blood = c('bleed*|blood|khoon|khun|खून|ब्लड|ब्लीडिंग');
const heavyBleed = c(
  `${NOT} stop|stopping|ruk*|band`,
  `ruk|band ${NOT}`,
  `ruk|band hi ${NOT}`,
  'नहीं|नही रुक*|बंद',
  'heavy|heavily|severe|severely|lots|profuse*|everywhere|pouring|gush*|dhaar|lagatar|continuous*|nonstop|fawwar*|through',
  'keeps|kept',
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
const fromHead = c('head', 'sir|sar se|mein|me|par|pe', 'सिर|सर से|में|पर');
const blackStool = c('black|kaali|kali|kaala|kala stool|stools|potty|motion|motions|latrine', 'काली|काला पॉटी|मल|दस्त');
const noseOrMouth = c('naak|nose|kaan|muh|munh|mooh|mouth|ear|ears|gums|masude|masudo|नाक|कान|मुंह');
const openedWound = c('stitch|stitches|tanke|taanke|tanka|wound|incision|ghav|टांके|घाव');
const comesApart = c('khul|khule|khula gaya|gaye|gayi|gya', 'opened|burst|gaping|pus|peep|mawad|मवाद', 'खुल गया|गए');
const muchBlood = c('bahut|bohot|zyada|jyada|heavy|बहुत|ज्यादा bleeding|ब्लीडिंग', 'bahut khoon|khun', 'bahut zyada|jyada|sara|saara khoon|khun', 'बहुत खून', 'बहुत ज्यादा खून');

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
  'fever fit|fits',
  'fit aaya|aya|aagaya|pada|aa|aaye',
  'mirgi|epileptic|epilepsy aa*|aayi|pad*|attack|fit',
  'jhatke le|lete|leti|khaa*|kha',
  'aankhein|aankhen|ankhein|aankh|aankhe palat*|ulat*|chadh*',
  'haath|hath pair|paer|pav akad*|ainth*|aith*|mud*',
  'body|badan|whole|full jerk*|shaking|jhatk*',
  'jerks|jerking|jerky',
  'आंखें पलट*|उलट*|चढ़*',
  'daura|daure|dora|dore pad*|aa|aaya|aaye|aate|par*',
  'jhatke aa|aaye|aate|lag*',
  'दौरा|दौरे पड़*|आ|आया|आए|आते',
  'झटके आ|आए|आते|लग*',
);

const shaking = c('shaking|shivering|kaanp*|kanp*|trembling|कांप*');
const eyesRolled = c('rolled|roll|rolling|upar|palat*|ulat*');

const poison = c('poison*|overdos*|snakebite|zeher|zehar|zahar|zahr|jehar|jahar', 'over dose', 'ज़हर|ओवरडोज़|ओवरडोज');
const snake = c('snake|saanp|saap|sap|naag|cobra|krait|viper|bichhu|bichhoo|bicchu|bichu|scorpion|सांप|नाग|बिच्छू|बिच्छु');
const bite = c('bite|bit|bitten|sting|stung|kaat*|kat|das|dasa|dank|dansh|काट*|डस|डंक');
const animal = c('dog|dogs|kutta|kutte|kutiya|monkey|bandar|billi|cat|jackal|कुत्ता|कुत्ते|बंदर|बिल्ली');
const toxic = c('chooha|chuha|chuhe|rat|machhar|mosquito|phenyl|phenol|acid|bleach|harpic|kerosene|pesticide|insecticide|detergent|keetnashak|battery|spray|repellent|liquid|sanitizer|sanitiser|thinner|petrol|diesel|paint|cleaner|chemical|फिनाइल|तेजाब|स्प्रे|क्लीनर',
  'naphthalene|naphthaline|mothball*|camphor|kapoor|soap|sabun|shampoo|perfume|dettol|savlon|lizol|turpentine|tarpin|dhatura|insect|toilet');
const strongPoison = c('phenyl|phenol|acid|harpic|pesticide|insecticide|keetnashak|kerosene|zeher|zehar|फिनाइल|तेजाब|ज़हर');
const atHand = c('bottle|leke|lekar|bottal|बोतल', 'le ke|kar', 'haath|hath mein|me');
const object = c('coin|coins|sikka|sikke|magnet|magnets|button|pin|needle|sui|nail|keel|screw|marble|kancha|kanche|bead|beads|moti|earring|ring|toy|khilona|bone|haddi|सिक्का|सुई|चुंबक|बटन');
const swallowedNow = c('swallowed|gulped', 'nigal liya|li|lee|gaya|gayi|gya|rakha', 'निगल लिया|ली|गया|गई');
const gasOrBlast = c('gas leak*', 'gas|cylinder|geyser phat*|fat*|blast*|burst*|se behosh', 'inhaled|breathed smoke|gas|fumes', 'सिलेंडर|गैस फट*|लीक');
const swallowed = c(
  'swallow*|drank|drunk|ate|eaten|consumed|took|taken|nigal*',
  'pi|pee|kha liya|li|gaya|gayi|liye|lee',
  'पी|खा लिया|ली|लीं|गया|गई|लिए',
  'निगल*',
);
const pills = c('tablet*|pill*|goli|goliya*|medicine*|dawai*|dawa|dava|गोली|गोलियां|गोलियाँ|दवाई*|दवा');
const ateNow = c('swallow*|nigal*', 'kha liya|li|liye|gaya|gayi', 'खा लिया|ली|लीं|गया|गई');
const tookNow = c('swallow*|nigal*|took|taken|consumed', 'kha|le liya|li|lee|liye|lin|gaya|gayi', 'खा|ले लिया|ली|लीं|लिए|गया|गई');
const wrongDose = c('wrong|galat|mistake|गलत', 'double|triple|extra dose|dosage|khurak', 'dose double|twice', 'do|teen baar dose|dawa|dawai|goli|insulin');
const dose = c('dose|dosage|khurak|insulin|injection|इंसुलिन|खुराक');
const childTook = c('bachche|bacche|bache|bachchi|bacchi|bachi|bete|beti ne', 'baby|child|toddler|kid|infant|son|daughter took|ate|swallowed|has', 'बच्चे|बच्ची|बेटे|बेटी ने');
const solidPill = c('tablet*|pill*|goli|goliya*|गोली|गोलियां|गोलियाँ');
const tooMany = c(
  'too many|much',
  'all the|my|his|her|of',
  'whole|full|entire|poori|puri|pura strip|patta|bottle',
  'by mistake',
  'galti se',
  'bahut sari|saari|zyada|jyada',
  'bahut|bohot goli|goliya*|tablet*|pills',
  'zyada|jyada',
  'बहुत सारी',
  'ज्यादा|ज़्यादा',
  'गलती से',
);

const anaphylaxis = c('anaphyla*', 'severe|serious|bad allerg*', 'allergic shock');
const airwayOrFace = c('throat|gala|gale|lip|lips|tongue|face|honth|hoth|hont|jeebh|jibh|zubaan|chehra', 'गला|गले|होंठ|जीभ|चेहरा');
const swelling = c('swell*|swollen|sooj*|suj*|phool*|phul*|सूज*|फूल*');

const pregnant = c('delivery|labour|labor|miscarriage|prasav|डिलीवरी|प्रसव|pregnan*|garbhvati|garbhwati|garbhavati|garbhwti', 'pet se hoon|hu|hun|hai', 'गर्भवती|गर्भावस्था|प्रेग*',
  '5th|6th|7th|8th|9th month',
  'paanchva|chhatha|chhata|saatva|satva|aathva|athva|nauva mahina|mahine|month',
  'paanchwan|chhatwan|saatwan|satwan|aathwan|athwan|nauwan|navan mahina|mahine|month',
  '4|5|6|7|8|9 mahina|mahine|months|month chal',
  'am|im 4|5|6|7|8|9 months|month');
const anyPain = c('pain*|dard|darad|cramp*|दर्द');
const blurred = c('blur*|dhundhl*|dhundl*|धुंधल*');
const inside = c('pet|womb|andar|inside|kokh|पेट|अंदर|कोख');
const unborn = c('baby*|bachch*|bacch*|bacha|fetus|foetus|बच्च*|शिशु');
const birthNow = c('paida ho|hua|hone', 'gave birth', 'baby is|coming|born', 'delivery ho', 'पैदा हो|हुआ');
const hereNow = c('ghar|raste|car|gaadi|auto|home|coming|abhi|just|taxi|घर|रास्ते|अभी');
const afterbirth = c('naal|placenta|aanval nahi|not|nhi', 'नाल नहीं');
const kicks = c('kick*|movement*|moving|move|hil*|ghoom*|ghum*|हिल*|घूम*|मूवमेंट');
const kickOnly = c('kick*|movement*|मूवमेंट');
const lessOrNone = c(`stop*|less|reduced|kam|band|बंद|कम|feel|${NOT}`);
const bleedingNow = c('bleed*|spotting|khoon|khun|खून|ब्लीडिंग', 'blood');
const severe = c('severe|sharp|unbearable|extreme|heavy|terrible|tez|bahut|zyada|jyada|तेज|तेज़|बहुत|ज्यादा');
const labour = c('labour|labor pain|pains', 'miscarriage', 'water|waters|waterbag broke|broken|burst|leaking', 'water bag', 'pani|paani toot*|tut*|phoot*|phut*', 'delivery hone|ka dard|wali|pain', 'पानी टूट*|फूट*', 'प्रसव पीड़ा');
const pregnancyDanger = c('pani|paani|water nikal*', 'water|waters broke|broken', 'baby not moving', 'bachcha|baccha hil nahi', 'pani nikal*', 'पानी निकल*');

const movement = c('movement*|moving|move|hil*|हिल*|मूवमेंट');

const injury = c(
  'accident|electrocut*|burnt|burned|drown*|stabbed|gunshot|knife|chaku|chaaku|चाकू',
  'electric shock',
  'fell from',
  'current|karant|bijli lag*|ne|pakad*|chipak*',
  'jal gaya|gayi|gaye|gya',
  'chhat|chat|seedhi|seedhiyon se gir*',
  'doob gaya|gayi',
  'एक्सीडेंट|दुर्घटना',
  'करंट|बिजली लग*',
  'जल गया|गई|गए',
  'छत|सीढ़ियों से गिर*',
);
const high = c('floor|manzil|chhat|chat|balcony|terrace|roof|ladder|tree|ped|stairs|seedhi*|sidhi*|bike|scooter|scooty|activa|cycle|bicycle|motorcycle|motorbike|gaadi|horse|मंजिल|छत|बालकनी|सीढ़*|बाइक|स्कूटर');
const fellDown = c('fell|falls|slipped|fallen', 'phisal|fisal gaya|gayi|gaye|kar|ke|gya', 'फिसल गया|गई|गए', 'gir gaya|gayi|gaye|gya|gyi|pada|padi|pade', 'gira|giri|gire', 'गिर गया|गई|गए|पड़ा|पड़ी', 'गिरा|गिरी');
const crushed = c('crush*|kuchal*', 'run over', 'hit by', 'dab gaya|gayi|gaye', 'fell on him|her|me|my|them|us|baby', 'kicked him|her|me|my|in', 'laat|lat maar*|mar*', 'par|pe|par bhaari|bhari gir*');
const hotThing = c('boiling|scald*|khaulta|khaulte|khaulti|उबलता|उबलते', 'hot|garam water|oil|tea|milk|coffee|soup', 'garam paani|pani|tel|chai|doodh|dal|daal', 'गर्म|गरम पानी|तेल|चाय|दूध');
const spilled = c('fell|spill*|gir*|burn*|jal*|गिर*|जल*');
const fire = c('aag lag*', 'caught|on fire', 'kapdon|kapde mein|me aag', 'jhulas*', 'आग लग*');
const sharpThing = c('nail|rod|glass|knife|kaanch|kanch|keel|keela|sariya|needle|sui|blade|screw|lakdi|कांच|कील|सुई|सरिया');
const goesIn = c('ghus*|through|pierc*|stuck|chubh*|embedded|घुस*');
const blade = c('blade|razor|chaku|knife|ब्लेड|चाकू');
const firecracker = c('cracker|crackers|firecracker*|pataka|patakha|patake|firework*|पटाखा|पटाखे');
const hurtBy = c('jal*|burn*|lag*|phat*|fat*|injur*|जल*|लग*|फट*');
const brokenBone = c('kamar|pair|paer|haath|hath|gardan|hip|kandha toot*|tut*','haddi|bone bahar|nikal*|toot*|tut*|sticking|out|visible|dikh', 'हड्डी बाहर|टूट*|निकल*');
const intoEye = c('acid|chemical|chuna|choona|bleach|phenyl|harpic|cement|glass|kaanch|kanch|spray|stick|pencil|thorn|kaanta|kanta|lakdi|cracker|pataka|patakha|तेजाब|केमिकल|कांच|चूना');
const shot = c('goli lagi|lag|maari|mari|chali', 'shot in|him|her|me|at', 'गोली लगी|लग|मारी');
const water = c('paani|pani|water|pool|river|nadi|talab|पानी|नदी');
const drowned = c('doob*|dub*|drown*|डूब*');
const violence = c('beat|beats|beaten|beating|hitting|attacked|peet*|pit', 'maar raha|rahi|rahe|rha|rhe|raha', 'मार रहा|रही|रहे', 'पीट*');
const attacker = c('husband|pati|father|sasur|saas|inlaws|he|they|woh|wo|log|boyfriend|son|beta|bhai|पति|वो|लोग');
const save = c('bachao|bachaiye|bachaao|बचाओ|बचाइए', 'bacha lo', 'save me|him|her|us', 'help help');
const collision = c('takkar|takar|crash|टक्कर');
const cutOff = c('kat gaya|gayi|gaye|gyi', 'cut off', 'deep cut|wound', 'cut is deep', 'कट गया|गई');
const head = c('head|sar|sir|सिर|सर');
const wound = c('injury|injured|hit|chot|phat|fat|phata|चोट|फट');
const onHead = c('head', 'sir|sar par|pe', 'सिर|सर पर');
const struck = c('fell|gir*|laga|lagi|lag|गिर*|लगा|लगी');

const newborn = c('newborn|navjaat|navjat|nawjaat|nawjat', 'new|just born', 'naya|naye|abhi janma|janme|paida', 'नवजात');
const babyOrAge = c('baby|infant|bachch*|bacch*|bach*|child|old|son|daughter|beta|bete|beti|munna|munni|शिशु|बच्च*|बेटा|बेटे|बेटी');
const fever = c(
  'body|badan|sharir|shareer garam|hot|warm|tap*',
  'very|bahut|feeling|feels|is hot|garam|warm',
  'tap raha|rahi|rahe|rha|rhi',
  'fever*|bukhar|bukhaar|temperature|temp|बुखार',
  'शरीर|बदन गर्म|गरम|तप*',
  'बहुत गर्म|गरम',
);
const notFeeding = c('not|isnt|stopped feeding|drinking|taking|sucking', 'wont|not|refuses|refusing to|feed|suck|drink', `doodh|milk|feed ${NOT}`, 'दूध नहीं');
const babyIsWeak = c('sleepy|drows*|letharg*|listless|floppy|limp|sust|सुस्त');

const selfHarm = c(
  'suicid*|khudkushi|khudkhushi|atmahatya|aatmahatya',
  'kill|killing|hurt|hurting|harm|harming|cut|cutting myself',
  'end|ending|take|taking my life',
  'self harm',
  'end it|things',
  'ending it',
  'sab|sabkuch|kuch khatam|khatm|khtm|finish kar*|krna|krdu',
  'सब|कुछ खत्म कर*',
  'cant|cannot go on|anymore',
  'cant|cannot take it|this anymore|any',
  'ab|mujhse aur nahi hota|saha|sahi|hoga',
  'bahut|bohot ho gaya ab nahi',
  'sleep forever',
  'never wake up',
  'want|wanna to disappear|vanish',
  'hamesha ke liye so|chala|chali|ja|jaun|door|dur',
  'chala|chali|chale|door|so jaun|jaunga|jaungi|jau hamesha',
  'marne ka|ke|ki man|mann|khayal|khyal|dil|soch*',
  'मरने का|के|की मन|ख्याल|दिल|सोच*',
  'cut|cutting|slit|slitting my wrist|wrists|arm|arms|thigh|thighs|legs|skin',
  'apne|apni|apna haath|hath|kalai|nas|naas kaat*|kat*',
  'pills|tablets in my hand',
  'take them all',
  'goodbye|suicide|last message|note|letter',
  'sab se dur|door chala|chali|jana|jaun|ja',
  'sabse dur|door chala|chali|jana|jaun|ja',
  'going to die',
  'am|is|are dying',
  'kisi ko meri zaroorat|zarurat|jarurat|parwah|parwaah nahi',
  'jaan le lunga|lungi|loon|lun|lena|leni',
  'जान ले|लेनी|लेना',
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
const live = c('want to live|exist', 'want to be alive|here|around', 'jeena|jina|jeene|jine|jiya|jee', 'जीना|जीने');
const life = c('life|living|zindagi|jindagi|jeena|jina|jeene|ज़िंदगी|जीना');
const endIt = c('end|ending|khatam|khatm|khtm|खत्म|thak*|tired|थक*|meaningless|pointless|useless|worthless|hopeless|bekaar|bekar|bojh|haar|bematlab|बेकार|बोझ|हार', 'not worth', 'no meaning|point|purpose|value', 'tang aa*');
const oneself = c('khud|khudko|myself|खुद', 'apne aap|ap', 'अपने आप');
const finish = c('khatam|khatm|khtm|finish|खत्म|nuksan|nuksaan|harm*|hurt*|maar*|zakhm|zakhmi|kaat*|jala*|नुकसान|मार*|काट*|जला*');
const withoutMe = c('without me', 'mere bina|bagair', 'मेरे बिना');
const betterOff = c('better|happier|happy|khush|behtar|fine|खुश|बेहतर');
const jump = c('jump*|kood*|kud|kudh|chhalang|chalang|कूद*|छलांग');
const jumpFrom = c('chhat|chat|building|bridge|pul|train|terrace|roof|balcony|nadi|river|floor|manzil|छत|पुल|ट्रेन|नदी|बिल्डिंग');
const underTrain = c('train|truck|bus|ट्रेन ke|के aage|samne|saamne|neeche|niche|आगे|सामने|नीचे');
const goNow = c('jaunga|jaungi|jaun|jau|let*|जाऊंगा|जाऊंगी|जाऊं');
const plansTo = c('want|going|gonna|plan|planning|tonight|thinking');
const takeAll = c('take|taking|swallow|swallowing all|every|many|them');
const willTake = c('kha|pee|pi lunga|lungi|loon|lun|leta|leti|lena', 'khaunga|khaungi|piunga|piungi', 'खा|पी लूंगा|लूंगी|लूं');
const bloodSugar = c('sugar|glucose|शुगर');
const veryLow = c('bahut|very|too|extremely|dangerously|kaafi|kafi low|kam|down|gir*', 'low ho|se', 'बहुत कम|लो');

const anyUnbearable = c('unbearable|asahniya|asahniye|bardasht|tadap*|writhing|excruciating|असहनीय|बर्दाश्त|तड़प*', 'khada|khadi|seedha|seedhi nahi ho');
const belly = c('stomach|abdomen|abdominal|belly|tummy|pet|पेट');
const verySevere = c('severe|sharp|extreme|terrible|worst|patthar', 'bahut|bohot|very|itna|बहुत tez|zyada|jyada|bad|dard|तेज|ज्यादा|दर्द');
const testicle = c('testicle*|testis|testes|scrot*|andkosh|अंडकोष');
const tearing = c('tearing|ripping|cheer*');
const loose = c('vomit*|ulti|ultiya*|dast|motion|motions|diarrhoea|diarrhea|latrine|उल्टी|दस्त');
const wontStop = c(`band|ruk|rukti|ruki|stop|stopping ${NOT}`, `${NOT} stop|stopping|ruk|band`, 'lagatar|nonstop|continuous*|constantly', 'बंद|रुक नहीं');
const badVomit = c('green|hara|hari|black|kaali|kali|coffee|हरी|काली');
const sunkenEyes = c('aankhe|aankhen|aankhein|eyes dhas*|dhans*|sunken', 'sunken eyes');
const darkLimb = c('kaala|kala|kaale|kaali|neela|nila|neele|black|blue|काला|नीला', 'gangrene');
const noUrine = c('not|hasnt|no|havent peed|urinated|urine|urinating', 'not|hasnt|havent passed urine','peshab|peshaab|urine|susu bilkul|band|ruk*|nahi|stopped|blocked', 'cant|cannot|not|unable|to pass|passing urine', 'पेशाब बंद|रुक*|नहीं|बिल्कुल');
const heatStroke = c('heatstroke|sunstroke', 'loo|lu lag gayi|gai|gaya|gyi', 'लू लग*');
const somethingHappened = c('ko kuch|kya ho gaya|gayi|raha|rahi|gya', 'something happened|wrong to|with', 'something is wrong with', 'usko|unko|unhe kuch|kya ho gaya|gayi|raha');
const callsForHelp = c('emergency|emergancy|emergncy|emergeny|emergenc*|ambulance|ambulence|ambulanc*|इमरजेंसी|इमर्जेंसी|आपातकाल*|एम्बुलेंस|एंबुलेंस', 'jaan ka|ko khatra');
const condition = c('condition|haalat|halat|tabiyat|tabiyet|tabyat|हालत|तबीयत');
const critical = c('critical|gambhir|gambheer|nazuk|naazuk|गंभीर|नाजुक', 'bahut|very|zyada|jyada|achanak|bohot|really|बहुत kharab|serious|bigad*|bad|khrab|critical|खराब|सीरियस', 'is serious|critical');
const verySerious = c('bahut|very|bohot|बहुत serious|critical|gambhir|seriouss|सीरियस|गंभीर');

/** Words that make a number a price or a service, not a measurement. */
const priceWords = c('rupees|rupee|rupaye|rupay|rs|inr|price|prices|rate|rates|charge|charges|cost|fees|fee|kharcha|discount|percent|off|package|free|lagenge|lagega|lagte|रुपये|रुपए|रेट|कीमत|चार्ज|फीस');
const bloodPressure = c('bp|बीपी', 'blood pressure', 'ब्लड प्रेशर');
const measuredFever = c('fever|bukhar|bukhaar|temperature|temp|बुखार');
const platelet = c('platelet*|प्लेटलेट*');

/** Tests and measurements that contain a word such as "blood" but describe no bleeding. */
const neutral = c(
  'blood test|tests|report|reports|group|bank|sugar|sample', 'blood pressure|donation|work',
  'khoon|khun ki|ka janch|jaanch|test|report|sample',
  'खून की|का जांच|टेस्ट|रिपोर्ट|सैंपल',
  'by accident',
  'paisa|paise|amount|balance|rupees|rupaye|rs|money kat*|cut|deduct*',
  'call|phone|line|light|bijli|ticket|connection kat*|cut',
  'पैसा|पैसे|फोन|कॉल|लाइट|बिजली कट*',
  'pulse oximeter|polio',
  'life insurance|time|line|style|care',
  'emergency contact|exit|kit|light|fund',
  `emergency ${NOT}`,
  'not|no an|any|a emergency',
  'not|no|non|koi emergency nahi|hai|here|now|please',
  'head office|nurse|branch|of',
  'dog|cat ke|ka|ki vaccine|injection|doctor',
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
  `${NOT} fine|ok|okay|good|well|better|theek|thik`, `${NOT} sahi|ठीक`,
  `theek|thik|sahi|ठीक ${NOT}`,
);

type Rule = { category: RedFlagCategory; concepts: readonly Concept[]; within: number };

const near = (category: RedFlagCategory, within: number, ...concepts: Concept[]): Rule => ({ category, concepts, within });
const any = (category: RedFlagCategory, concept: Concept): Rule => ({ category, concepts: [concept], within: 0 });

const RULES: readonly Rule[] = [
  any('chest_pain', heartAttack),
  near('chest_pain', 6, chest, pain),
  near('chest_pain', 4, heart, pain),
  near('chest_pain', 10, heart, leftSide, pain),
  near('chest_pain', 3, heart, poundingHeart),
  any('chest_pain', coldSweat),
  any('chest_pain', sinkingHeart),
  near('chest_pain', 10, chest, sweating),
  near('chest_pain', 8, chest, vomitOrCough, sweating),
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
  near('unconscious', 6, person, fellDown),
  near('unconscious', 6, drowsy, veryMuch),
  near('unconscious', 6, drowsy, young),
  near('unconscious', 5, person, confusion),
  near('unconscious', 5, person, recognise, not),
  near('unconscious', 8, sweating, dizzy),
  near('stroke', 8, fell, lossOfFunction),
  any('stroke', strokePhrases),
  near('stroke', 7, sudden, lossOfFunction),
  near('stroke', 6, oneSide, lossOfFunction),
  near('stroke', 4, limb, numb),
  near('stroke', 5, limb, limbFails),
  near('stroke', 9, person, fallsSilent),
  near('stroke', 6, sudden, sightLost),
  near('stroke', 6, eyes, sightLost),
  near('stroke', 6, sudden, confusion),
  near('stroke', 6, sudden, speech),
  near('stroke', 7, headache, worstEver),
  any('stroke', burstingHead),
  near('stroke', 12, stiffNeck, fever),
  near('stroke', 5, face, crooked),
  any('bleeding', muchBlood),
  near('bleeding', 5, blood, heavyBleed),
  near('bleeding', 3, blood, vomitOrCough),
  near('bleeding', 5, fromHead, blood),
  near('bleeding', 2, noseOrMouth, blood),
  near('bleeding', 5, openedWound, comesApart),
  any('bleeding', blackStool),
  any('seizure', seizure),
  near('seizure', 5, person, shaking),
  near('seizure', 4, eyes, eyesRolled),
  any('poisoning', poison),
  near('poisoning', 5, snake, bite),
  near('poisoning', 5, toxic, swallowed),
  near('poisoning', 8, pills, tooMany, swallowed),
  near('poisoning', 8, pills, wrongDose, tookNow),
  near('poisoning', 6, dose, wrongDose, tookNow),
  near('poisoning', 8, childTook, solidPill, tookNow),
  near('poisoning', 6, object, swallowedNow),
  near('poisoning', 5, object, ateNow),
  any('poisoning', swallowedNow),
  near('self_harm', 4, strongPoison, atHand),
  any('poisoning', gasOrBlast),
  near('other_urgent', 5, animal, bite),
  any('allergy', anaphylaxis),
  near('allergy', 6, airwayOrFace, swelling),
  any('pregnancy', labour),
  near('pregnancy', 12, pregnant, bleedingNow),
  near('pregnancy', 12, pregnant, severe, pain),
  near('pregnancy', 12, pregnant, pregnancyDanger),
  near('pregnancy', 12, pregnant, movement, not),
  near('pregnancy', 6, birthNow, hereNow),
  any('pregnancy', afterbirth),
  near('pregnancy', 12, pregnant, blurred),
  near('pregnancy', 12, pregnant, fellDown),
  near('pregnancy', 10, pregnant, anyPain),
  near('pregnancy', 5, unborn, inside, kicks, lessOrNone),
  near('pregnancy', 5, unborn, kickOnly, lessOrNone),
  near('newborn_fever', 10, newborn, fever),
  near('newborn_fever', 10, newborn, notFeeding),
  near('newborn_fever', 10, newborn, babyIsWeak),
  any('serious_injury', injury),
  any('serious_injury', collision),
  any('serious_injury', cutOff),
  near('serious_injury', 4, head, wound),
  near('serious_injury', 5, onHead, struck),
  near('serious_injury', 5, high, fellDown),
  any('serious_injury', crushed),
  near('serious_injury', 5, sharpThing, goesIn),
  near('serious_injury', 6, firecracker, hurtBy),
  near('serious_injury', 5, hotThing, spilled),
  any('serious_injury', fire),
  any('serious_injury', brokenBone),
  near('serious_injury', 6, eyes, intoEye),
  any('serious_injury', shot),
  near('serious_injury', 4, water, drowned),
  near('serious_injury', 5, attacker, violence),
  any('serious_injury', save),
  any('self_harm', selfHarm),
  near('self_harm', 4, live, not),
  near('self_harm', 4, life, endIt),
  near('self_harm', 4, oneself, finish),
  near('self_harm', 8, withoutMe, betterOff),
  near('self_harm', 6, jumpFrom, jump),
  near('self_harm', 4, limb, blade),
  near('self_harm', 3, underTrain, goNow),
  near('self_harm', 8, plansTo, takeAll, pills),
  near('self_harm', 4, poison, willTake),
  near('other_urgent', 4, bloodSugar, veryLow),
  near('other_urgent', 6, anyPain, anyUnbearable),
  near('other_urgent', 7, belly, anyPain, verySevere),
  near('other_urgent', 6, testicle, anyPain),
  near('other_urgent', 6, tearing, anyPain),
  near('other_urgent', 5, loose, wontStop),
  near('other_urgent', 3, vomitOrCough, badVomit),
  any('other_urgent', sunkenEyes),
  near('other_urgent', 3, limb, darkLimb),
  near('other_urgent', 6, limb, swelling, sudden),
  any('other_urgent', noUrine),
  any('other_urgent', heatStroke),
  near('other_urgent', 4, condition, critical),
  near('other_urgent', 3, person, somethingHappened),
  any('other_urgent', verySerious),
];

const isNear = (spans: readonly Span[], at: number, within: number) => spans.some((span) => span.start - at <= within && at - span.end <= within);
/** The index of every word that passes the test, as a match. */
const wordsWhere = (tokens: readonly string[], test: (token: string, index: number) => boolean): Span[] =>
  tokens.flatMap((token, index) => (test(token, index) ? [{ start: index, end: index }] : []));

const NUMBER_WORDS = new Map(
  Object.entries({
    1: 'one ek एक', 2: 'two do दो', 3: 'three teen तीन', 4: 'four char chaar चार', 5: 'five paanch panch पांच', 6: 'six chhe che छह छः', 7: 'seven saat sat सात', 8: 'eight aath ath आठ',
    9: 'nine nau नौ', 10: 'ten das दस', 12: 'twelve barah बारह', 15: 'fifteen pandrah पंद्रह', 20: 'twenty bees bis बीस', 30: 'thirty tees tis तीस',
  }).flatMap(([number, words]) => words.split(' ').flatMap((word) => tokenize(word).map((token) => [token, Number(number)] as const))),
);
const numberIn = (token: string | undefined): number | undefined => (token === undefined ? undefined : /^\d{1,3}$/.test(token) ? Number(token) : NUMBER_WORDS.get(token));

/** "5 days of medicine" and "650 mg" are not five or 650 tablets. */
const unit = c('day|days|din|week|weeks|hafte|hafta|month|months|mahine|mahina|year|years|saal|hour|hours|ghante|minute|minutes|min|baje|bje|am|pm|th|st|nd|rd|mg|ml|mcg|gm|percent|rupees|rs|times|baar|दिन|हफ्ते|महीने|साल|घंटे|बजे');

/** "20 crocin kha li", "neend ki 15 goliyan le li". */
function matchManyPills(tokens: readonly string[]): Span[] {
  const taken = tookNow.find(tokens);
  if (taken.length === 0) return [];
  const eaten = ateNow.find(tokens);
  return wordsWhere(tokens, (token, index) => {
    const count = /^\d{1,3}$/.test(token) ? Number(token) : 0;
    if (count < 5 || count > 200 || unit.isIn(tokens.slice(index + 1, index + 2))) return false;
    const after = tokens.slice(index + 1, index + 5);
    return ((pills.isIn(after) || hasMedicineName(after)) && isNear(taken, index, 8)) || isNear(eaten, index, 3);
  });
}

/** Readings so far from the usual that waiting is dangerous: sugar, blood pressure, fever and platelets. A price is not a reading. */
function matchDangerousReading(tokens: readonly string[]): Span[] {
  if (priceWords.isIn(tokens)) return [];
  const sugar = bloodSugar.find(tokens);
  const pressure = bloodPressure.find(tokens);
  const hot = measuredFever.find(tokens);
  const platelets = platelet.find(tokens);
  return wordsWhere(tokens, (token, index) => {
    // A platelet count is written in full, such as 15000.
    if (/^\d{4,5}$/.test(token) && Number(token) <= 20_000 && isNear(platelets, index, 4)) return true;
    if (!/^\d{2,3}$/.test(token) || unit.isIn(tokens.slice(index + 1, index + 2))) return false;
    const value = Number(token);
    if (value >= 104 && value <= 110 && isNear(hot, index, 4)) return true;
    if (isNear(sugar, index, 4) && (value < 60 || value >= 400)) return value >= 15;
    if (!isNear(pressure, index, 4)) return false;
    const lower = /^\d{2,3}$/.test(tokens[index + 1] ?? '') ? Number(tokens[index + 1]) : undefined;
    return (value >= 180 && value <= 300) || (lower !== undefined && lower < value && (lower >= 120 || value <= 85));
  });
}

/** A call for help without a reason. A question about the price of an ambulance is not one. */
const matchCallForHelp = (tokens: readonly string[]): Span[] => (priceWords.isIn(tokens) ? [] : callsForHelp.find(tokens));

const DAYS_PER_UNIT: readonly (readonly [Concept, number])[] = [
  [c('day|days|din|दिन'), 1],
  [c('week|weeks|hafte|hafta|हफ्ते|हफ्ता|सप्ताह'), 7],
  [c('month|months|mahine|mahina|महीने|महीना'), 30],
];
const NEWBORN_MAX_DAYS = 90;

/** "2 din se" and "since 2 days" say how long a fever has lasted, not how old the baby is. */
const lasting = c('se|say|से');
const lastingBefore = c('since|for|from|last|past|pichle|पिछले');

/** "15 din ke bachche ko bukhar": a baby up to about three months old who has a fever, does not drink or is limp. */
function matchIllYoungBaby(tokens: readonly string[]): Span[] {
  const babies = babyOrAge.find(tokens);
  const signs = [fever, notFeeding, babyIsWeak].flatMap((sign) => sign.find(tokens));
  if (babies.length === 0 || signs.length === 0) return [];
  return wordsWhere(tokens, (token, index) => {
    const perUnit = DAYS_PER_UNIT.find(([days]) => days.isIn(tokens.slice(index + 1, index + 2)))?.[1];
    const count = numberIn(token);
    if (perUnit === undefined || count === undefined || count * perUnit > NEWBORN_MAX_DAYS) return false;
    if (lasting.isIn(tokens.slice(index + 2, index + 3)) || lastingBefore.isIn(tokens.slice(Math.max(0, index - 1), index))) return false;
    return isNear(babies, index, 6) && isNear(signs, index, 12);
  });
}

const MATCHERS: readonly (readonly [RedFlagCategory, (tokens: readonly string[]) => Span[]])[] = [
  ['newborn_fever', matchIllYoungBaby],
  ['poisoning', matchManyPills],
  ['other_urgent', matchDangerousReading],
  ['other_urgent', matchCallForHelp],
];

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
    const found = findNear(tokens, rule.within, rule.concepts);
    if (found.length > 0) categories.add(rule.category);
    for (const span of found) spans.push(span);
  }
  for (const [category, match] of MATCHERS) {
    const found = match(tokens);
    if (found.length > 0) categories.add(category);
    for (const span of found) spans.push(span);
  }

  if (categories.size === 0) return { level: 'none', categories: [] };
  return { level: isSettledPast(tokens, categories, spans) ? 'gentle' : 'emergency', categories: [...categories] };
}
