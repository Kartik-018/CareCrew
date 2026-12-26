import { Concept, tokenize } from './text';

const c = (...phrases: string[]) => new Concept(...phrases);

/** Common generic and Indian brand names. The endings in `isMedicineWord` catch many more. */
const medicineNames = c(
  'paracetamol|crocin|dolo|calpol|combiflam|ibuprofen|brufen|aspirin|ecosprin|disprin|saridon|diclofenac|voveran|aceclofenac|nimesulide',
  'azithral|augmentin|cefixime|taxim|ofloxacin|norflox|metrogyl|flagyl|doxycycline|zifi|monocef|cephalexin',
  'cetirizine|cetzine|levocetirizine|montair|montelukast|allegra|avil|benadryl|ascoril|corex|asthalin|foracort|budecort|deriphyllin',
  'pan|pantop|pantocid|omez|rantac|ranitidine|gelusil|digene|eno|domperidone|ondansetron|ondem|emeset|loperamide|eldoper',
  'glycomet|insulin|glimepiride|amaryl|januvia|thyronorm|eltroxin|thyroxine|telma|amlong|amlokind|lasix|clopidogrel|warfarin',
  'alprazolam|alprax|clonazepam|clonotril|diazepam|zolpidem|sertraline|escitalopram|fluoxetine|tramadol|morphine|codeine',
  'prednisolone|wysolone|dexamethasone|betnovate|candid|ivermectin|albendazole|zentel|hydroxychloroquine|methotrexate',
  'ors|electral|shelcal|becosules|limcee|neurobion|zincovit|evion|livogen|folic',
  'पैरासिटामोल|क्रोसिन|डोलो|इंसुलिन|एस्पिरिन|कॉम्बिफ्लेम',
);
const MEDICINE_ENDINGS = /.{3,}(cilin|mycin|micin|prazole|statin|sartan|olol|dipine|gliptin|formin|oxacin|conazole|cycline|zepam|zolam|triptan|profen|cetam|dronate|gliflozin|parin)$/;

/** Words must already be tokenized. "april" and similar everyday words never match the endings used here. */
export function hasMedicineName(tokens: readonly string[]): boolean {
  return medicineNames.isIn(tokens) || tokens.some((token) => MEDICINE_ENDINGS.test(token));
}

/** Hindi and Hinglish words for things that a clinic usually writes in English in its price list. */
const ENGLISH: Readonly<Record<string, string>> = {
  अल्ट्रासाउंड: 'ultrasound', सोनोग्राफी: 'sonography', एक्सरे: 'xray', ईसीजी: 'ecg', थायराइड: 'thyroid', शुगर: 'sugar', विटामिन: 'vitamin', लिपिड: 'lipid', डायबिटीज: 'diabetes',
  टेस्ट: 'test', जांच: 'test', janch: 'test', jaanch: 'test', पैकेज: 'package', प्रोफाइल: 'profile', सैंपल: 'sample', खून: 'blood', khoon: 'blood', khun: 'blood', पेशाब: 'urine', peshab: 'urine',
  घर: 'home', ghar: 'home', पार्किंग: 'parking', कैंसिल: 'cancel', फास्टिंग: 'fasting',
};
const ENGLISH_BY_TOKEN = new Map(Object.entries(ENGLISH).map(([word, english]) => [tokenize(word)[0] ?? word, tokenize(english)[0] ?? english]));
/** The same words with the common ones in English, to compare a message with a name such as "Thyroid test". */
export const inEnglish = (tokens: readonly string[]): string[] => tokens.map((token) => ENGLISH_BY_TOKEN.get(token) ?? token);

export const medicineWord = c(
  'medicine*|medication*|tablet*|pill*|capsule*|syrup*|antibiotic*|painkiller*|injection*|steroid*|ointment*|cream|creams|lotion*|eyedrop*|drops|inhaler*|vitamin*|supplement*',
  'dawa*|dava|dawai*|goli|goliya*|dose|dosage|khurak',
  'दवा*|गोली|गोलियां|गोलियाँ|सिरप|इंजेक्शन|खुराक|एंटीबायोटिक',
);

export const symptom = c(
  'pain*|ache*|headache*|migraine*|fever*|cough*|cold|flu|vomit*|nausea|diarrhea|diarrhoea|rash*|itch*|swell*|swollen|dizz*|giddiness|weakness|fatigue|tired',
  'infection*|allergy|allergic|burning|acidity|constipation|bleed*|discharge|wound|lump|cramp*|numb|numbness|symptom*|sore|pimple*|acne|hairfall|sneez*|insomnia',
  'loose motion|motions',
  'dard|darad|bukhar|bukhaar|khansi|khaansi|jukam|zukaam|zukam|ulti|ultiya*|dast|khujli|khujali|sujan|soojan|kamzori|kamjori|chakkar|jalan|kabz|gaanth|gath|thakan|daane|chot|ghav',
  'neend nahi|nhi',
  'दर्द|बुखार|खांसी|जुकाम|उल्टी|दस्त|खुजली|सूजन|कमजोरी|चक्कर|जलन|कब्ज|गांठ|थकान|दाने|चोट|घाव',
);

export const disease = c(
  'diabetes|diabetic|hypertension|dengue|malaria|typhoid|cancer|tumor|tumour|asthma|thyroid|anemia|anaemia|gastritis|ulcer|pneumonia|covid|tb|tuberculosis',
  'depression|anxiety|uti|pcos|pcod|arthritis|hepatitis|jaundice|hiv|aids|epilepsy|eczema|psoriasis|cholesterol|obesity|sinusitis|bronchitis|appendicitis|hernia|piles|viral|influenza|infection*|migraine|piliya',
  'sugar ki bimari',
  'kidney|heart|liver|lung|skin disease|failure|problem|condition',
  'high|low bp|sugar',
  'मधुमेह|डायबिटीज|डेंगू|मलेरिया|टाइफाइड|कैंसर|अस्थमा|थायराइड|पीलिया|संक्रमण|निमोनिया',
);

/** Things that are measured or reported in tests. */
export const labValue = c(
  'sugar|glucose|bp|hb|haemoglobin|hemoglobin|cholesterol|creatinine|tsh|hba1c|platelet*|wbc|rbc|esr|crp|uric|bilirubin|sgpt|sgot|triglyceride*|vitamin|spo2|pulse|psa',
  'report|reports|result|results|reading|readings|level|levels|value|values|count|counts|scan|xray|ecg|mri|ultrasound|sonography',
  'शुगर|बीपी|रिपोर्ट|हीमोग्लोबिन|कोलेस्ट्रॉल|नतीजा|प्लेटलेट*',
);

export const judgement = c(
  'normal|abnormal|high|low|borderline|elevated|raised|positive|negative|fine|good|bad|serious|dangerous|risky|alarming|concerning|worrying|stable|healthy|excellent|satisfactory',
  'theek|thik|teek|sahi|kharab|zyada|jyada|kam|badha|badhi|ghata|samanya',
  'range|limit|limits',
  'नॉर्मल|सामान्य|ठीक|सही|खराब|ज्यादा|कम|बढ़ा|बढ़ी',
);
