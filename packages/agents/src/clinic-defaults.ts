import { AGENT_IDS, ALWAYS_ON, newId, type AgentId, type Clinic, type Entities } from '@carecrew/core';
import type { ClinicStore } from '@carecrew/store';
import { templateBody, TEMPLATES, type TemplateName } from './wording';

/** What patients agree to. The clinic can change the words in Settings. */
export const defaultConsentTexts = (clinic: string): Clinic['consentTexts'] => ({
  care: {
    en: `${clinic} may send me messages about my appointments, reports, payments and follow-ups.`,
    hi: `${clinic} मुझे अपॉइंटमेंट, रिपोर्ट, भुगतान और फ़ॉलो-अप के बारे में मैसेज भेज सकता है।`,
    hinglish: `${clinic} mujhe appointment, report, payment aur follow-up ke messages bhej sakta hai.`,
  },
  marketing: {
    en: `${clinic} may send me offers and news. I can stop at any time.`,
    hi: `${clinic} मुझे ऑफ़र और खबरें भेज सकता है। मैं इसे कभी भी बंद कर सकता/सकती हूँ।`,
    hinglish: `${clinic} mujhe offers aur news bhej sakta hai. Main ise kabhi bhi band kar sakta/sakti hoon.`,
  },
  guardian: {
    en: `I am the parent or guardian of this patient and agree to receive messages about their care from ${clinic}.`,
    hi: `मैं इस मरीज़ का/की माता-पिता या अभिभावक हूँ और ${clinic} से इनकी देखभाल के मैसेज पाने के लिए सहमत हूँ।`,
    hinglish: `Main is patient ka/ki parent ya guardian hoon aur ${clinic} se inki care ke messages paane ke liye agree karta/karti hoon.`,
  },
});

/** Every clinic starts with settings for each agent and our wording for each WhatsApp template. */
export async function addDefaults(
  store: ClinicStore,
  stamp: { clinicId: string; createdAt: string; updatedAt: string },
  { fullAuto = [], approval }: { fullAuto?: readonly AgentId[]; approval: Entities['templates']['approval'] },
): Promise<void> {
  for (const agent of AGENT_IDS) {
    const autonomy = ALWAYS_ON.includes(agent) || fullAuto.includes(agent) ? 'full_auto' : 'auto_safe';
    await store.agentSettings.insert({ ...stamp, id: `${stamp.clinicId}-${agent}`, agent, enabled: true, autonomy, tone: 'warm' });
  }
  for (const name of Object.keys(TEMPLATES) as TemplateName[]) {
    for (const language of ['en', 'hi', 'hinglish'] as const) {
      await store.templates.insert({ ...stamp, id: newId(), name, language, category: 'utility', body: templateBody(name, language), approval });
    }
  }
}
