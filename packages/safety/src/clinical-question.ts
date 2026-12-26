import { Concept, findNear, tokenize } from './text';
import { disease, hasMedicineName, judgement, labValue, medicineWord, symptom } from './vocabulary';

export type ClinicalTopic = 'symptom' | 'medicine' | 'result' | 'treatment';

const c = (...phrases: string[]) => new Concept(...phrases);

const meaning = c('mean|means|meaning|matlab|explain|samjha*|interpret*|worry|problem|chinta|मतलब|समझा*|चिंता', 'kuch|koi|sab|anything|something galat|wrong|gadbad|garbar', 'कुछ|कोई गलत|गड़बड़');
const measurement = c(Array.from({ length: 400 }, (_, index) => String(index + 1)).join('|'));
const measured = c('sugar|glucose|bp|hb|haemoglobin|hemoglobin|cholesterol|creatinine|tsh|hba1c|platelet*|spo2|uric|शुगर|बीपी|हीमोग्लोबिन');
const treatment = c(
  'treatment*|ilaj|ilaaj|surgery|operation|remedy|remedies|parhez|precaution*|diet|cure|therapy|biopsy|chemo*|इलाज|ऑपरेशन|परहेज|सर्जरी',
  'side effect|effects',
  'home remedy|remedies',
  'gharelu nuskha|nuskhe|upay',
  'what should i do|eat|take|avoid',
  'should i take|stop|continue|eat|drink|avoid|worry|skip',
  'can i eat|drink|take|exercise',
  'kya karu|karun|karoon|karna chahiye',
  'kya kha|khau|khaun|khana|khaye|khayen|khilaye|khilau',
  'kya le|lu|lun|loon|lena|dena|du|dun chahiye|sakte|sakta|sakti',
  'is it safe|serious|dangerous|contagious|curable|normal',
  'safe|khatarnak|serious hai|h',
  'theek|thik|sahi|better|normal ho jaunga|jaungi|jayega|jayegi|jaenge|paunga|paungi',
  'will i|he|she|it|we be|get|feel better|fine|normal|cured',
  'need to see a|the doctor|dr',
  'doctor|dr ko dikhana chahiye|padega|zaroori|zaruri',
  'how much|many|long|often should|do|can|must i|he|she|we take|give|use|continue',
  'how much|many|often to take|give|use',
  'bachche|bacche|bete|beti|baby|papa|mummy|kids ko kitna|kitni|kitne|kya|kab|kaise|dena',
  'usko|unko|isko kitna|kitni|kitne|kab|kaise dena|de|du|dun|khilana|pilana',
  'क्या करूं|करूँ|करना|खाऊं|खाएं|लेना',
);
const test = c('test|tests|scan|xray|ecg|mri|ultrasound|sonography', 'package|packages|profile|checkup|biopsy|cbc|echo|tmt', 'टेस्ट|जांच|पैकेज|स्कैन|एक्सरे|अल्ट्रासाउंड');
/** Which test somebody needs, and why or when, is a doctor's decision. "Do I need an appointment for a test?" is not. */
export const needOfTest = c(
  'karwana|karwani|karwane|karana|karani|karane chahiye|zaroori|zaruri|jaruri|padega|padegi|padenge',
  'kyun|kyu|kyon|kab|kitni|kitne karwana|karwani|karana|karani',
  'kitni|kitne baar|din',
  'karwau|karwaun|karwaoon|karwayen|karwaye|karau|karaun',
  'kaunsa|konsa|kaunse|konse|which test|tests|scan|package|checkup|profile lena|le|lu|loon|karna|karu|karun|should',
  'should i|we|he|she get|do|have|take|undergo|repeat',
  'i|we|he|she should get|do|have|take|undergo|repeat',
  'what|which test|tests|scan|scans do|does|should i|we|he|she need|get|do|take',
  'is|are this|the|that|these test|tests|scan|xray|ecg|mri|ultrasound|package necessary|needed|required',
  'why do|should|does i|we|he|she need|get|do|have|take|undergo',
  'do|does i|we|he|she really|actually need',
  'do|does i|we|he|she need a|an|this|the|these|that test|tests|scan|xray|ecg|mri|ultrasound',
  'how often',
  'test|tests|scan|xray|ecg|mri|ultrasound|sonography necessary|zaroori|zaruri|jaruri|kyun|kyu',
  'करवाना|करवानी|कराना|करानी चाहिए|जरूरी|ज़रूरी',
  'क्यों|कब करवाना|कराना|करवानी|करानी',
  'कौनसा|कौन सा टेस्ट|पैकेज',
);
/** Requests about paperwork, prices or times that contain a clinical word but ask nothing medical. */
const administrative = c(
  'report|reports|result|results ready|kab|kahan|email|whatsapp|bhej*|download|collect', 'report|reports|result|results milegi|milega|copy|print|link',
  'रिपोर्ट कब|कहां|तैयार',
);

/** Finds medical questions that only a doctor or nurse may answer. */
export const clinicalTopics = (text: string): ClinicalTopic[] => topicsIn(tokenize(text));

export function topicsIn(words: readonly string[]): ClinicalTopic[] {
  const tokens = [...words];
  for (const { start } of administrative.find(tokens)) tokens[start] = '_';

  const topics: ClinicalTopic[] = [];
  if (symptom.isIn(tokens) || disease.isIn(tokens)) topics.push('symptom');
  if (medicineWord.isIn(tokens) || hasMedicineName(tokens)) topics.push('medicine');
  if (
    findNear(tokens, 6, [labValue, judgement]).length > 0 ||
    findNear(tokens, 6, [labValue, meaning]).length > 0 ||
    findNear(tokens, 3, [measured, measurement]).length > 0
  ) {
    topics.push('result');
  }
  if (treatment.isIn(tokens) || findNear(tokens, 6, [test, needOfTest]).length > 0) topics.push('treatment');
  return topics;
}
