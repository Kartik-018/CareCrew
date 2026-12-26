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
  'क्या करूं|करूँ|करना|खाऊं|खाएं|लेना',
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
  if (treatment.isIn(tokens)) topics.push('treatment');
  return topics;
}
