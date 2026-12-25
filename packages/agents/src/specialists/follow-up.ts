import { wording } from '../wording';
import { askWhoYouAre, checkWhoYouAre } from './identity';
import type { AgentInput, AgentResult, Specialist } from './types';

async function read({ tools, language, doctors }: AgentInput, carePlanId: string): Promise<AgentResult | undefined> {
  const note = await tools.use('findCareNote', { carePlanId });
  const doctor = doctors.find((item) => item.id === note?.doctorId);
  // The doctor's words are quoted from the record. Nothing is added, shortened or explained.
  return note && doctor && { reply: wording.careReminder[language](doctor.name, note.text), quotes: { carePlanIds: [note.carePlanId] } };
}

/** Passes on what the doctor entered, word for word, to a confirmed patient only. */
export const followUp: Specialist = {
  id: 'follow_up',
  intents: ['reminder'],
  asks: ['identity'],
  async handle(input) {
    const { pending, answer, tools } = input;
    if (pending?.kind === 'identity' && pending.goal === 'care_plan' && answer) {
      const checked = await checkWhoYouAre(input, pending);
      return checked === 'confirmed' ? read(input, pending.targetId) : checked;
    }
    const note = await tools.use('findCareNote', {});
    if (!note) return undefined;
    if (await tools.use('isIdentityVerified', {})) return read(input, note.carePlanId);
    return askWhoYouAre(input, { goal: 'care_plan', targetId: note.carePlanId });
  },
};
