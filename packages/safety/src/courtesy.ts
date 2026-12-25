import type { PatientLanguage } from './emergency-reply';
import { tokenize } from './text';

/**
 * The only words an AI may use in the friendly line it adds above a fixed reply. None of them can promise anything,
 * give a fact or say something about health.
 */
export const COURTESY_WORDS: Readonly<Record<PatientLanguage, string>> = {
  en: 'hello hi good morning afternoon evening thank thanks you very much so for your message messaging writing contacting reaching out to us letting know telling the and we are i am happy glad here help with this',
  hi: 'नमस्ते धन्यवाद शुक्रिया आपका आपके बहुत मैसेज संदेश के लिए हमें बताने लिखने भेजने संपर्क करने का से हम यहाँ हैं मदद',
  hinglish: 'namaste hello hi thank you thanks shukriya dhanyavaad aapka aapke bahut message ke liye humein hume batane likhne bhejne contact karne ka ki se hum yahan hain help madad',
};
export const MAX_COURTESY_WORDS = 14;

/** True when a line is only a thank-you or a greeting in the patient's language. */
export function isCourtesy(line: string, language: PatientLanguage): boolean {
  const allowed = new Set(tokenize(COURTESY_WORDS[language]));
  const words = tokenize(line);
  return words.length > 0 && words.length <= MAX_COURTESY_WORDS && words.every((word) => allowed.has(word));
}
