import { toIst, type Entities, type Language } from '@carecrew/core';

type AgentSetting = Entities['agentSettings'];

function isWithinHours({ hours }: AgentSetting, now: Date): boolean {
  if (!hours) return true;
  const { hour, minute } = toIst(now);
  const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return hours.start <= time && time < hours.end;
}

/** Whether an agent may answer a patient now. If not, a person gets the message. */
export function mayAnswer(setting: AgentSetting | undefined, language: Language, now: Date): boolean {
  return !setting || (setting.enabled && (setting.languages?.includes(language) ?? true) && isWithinHours(setting, now));
}

/** The language for a message the clinic starts: the patient's own, or the first one this agent uses. */
export function languageFor(setting: AgentSetting | undefined, language: Language): Language {
  return setting?.languages && !setting.languages.includes(language) ? (setting.languages[0] ?? language) : language;
}
