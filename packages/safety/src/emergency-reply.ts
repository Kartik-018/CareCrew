import {
  NATIONAL_EMERGENCY_NUMBER,
  TELE_MANAS_NUMBER,
  TELE_MANAS_TOLL_FREE,
  type ClinicEmergencyNumbers,
} from '@carecrew/config';
import type { RedFlagCategory } from './red-flags';

export type PatientLanguage = 'en' | 'hi' | 'hinglish';

interface ReplyInput {
  categories: readonly RedFlagCategory[];
  language: PatientLanguage;
  clinicNumbers?: ClinicEmergencyNumbers;
}

const TEXT = {
  en: {
    act: (numbers: string) => `This may be an emergency. Please call ${numbers} now, or go to the nearest emergency department.`,
    or: ' or ',
    support: `You are not alone. You can also talk to someone right now, free and at any hour, on Tele-MANAS: ${TELE_MANAS_NUMBER} or ${TELE_MANAS_TOLL_FREE}.`,
    staff: 'Our staff have been alerted. Please do not wait for a reply here.',
  },
  hi: {
    act: (numbers: string) => `यह इमरजेंसी हो सकती है। कृपया अभी ${numbers} पर कॉल करें या नज़दीकी इमरजेंसी विभाग जाएँ।`,
    or: ' या ',
    support: `आप अकेले नहीं हैं। आप अभी, किसी भी समय, मुफ़्त में टेली-मानस पर बात कर सकते हैं: ${TELE_MANAS_NUMBER} या ${TELE_MANAS_TOLL_FREE}।`,
    staff: 'हमारे स्टाफ़ को सूचना दे दी गई है। कृपया यहाँ जवाब का इंतज़ार न करें।',
  },
  hinglish: {
    act: (numbers: string) => `Yeh emergency ho sakti hai. Please abhi ${numbers} par call karein ya nazdeeki emergency department jaayein.`,
    or: ' ya ',
    support: `Aap akele nahi hain. Aap abhi, kisi bhi samay, free mein Tele-MANAS par baat kar sakte hain: ${TELE_MANAS_NUMBER} ya ${TELE_MANAS_TOLL_FREE}.`,
    staff: 'Hamare staff ko alert kar diya gaya hai. Please yahan reply ka wait na karein.',
  },
} as const;

/** Fixed guidance sent as soon as an emergency is suspected. It gives no medical advice and asks nothing. */
export function emergencyReply({ categories, language, clinicNumbers }: ReplyInput): string {
  const text = TEXT[language];
  const numbers = [NATIONAL_EMERGENCY_NUMBER, clinicNumbers?.emergency, clinicNumbers?.ambulance];
  const unique = [...new Set(numbers.filter((number) => number !== undefined))];
  const lines = [text.act(unique.join(text.or))];
  if (categories.includes('self_harm')) lines.push(text.support);
  lines.push(text.staff);
  return lines.join('\n\n');
}
