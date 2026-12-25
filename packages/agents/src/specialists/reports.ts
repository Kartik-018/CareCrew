import { wording } from '../wording';
import { askWhoYouAre, checkWhoYouAre } from './identity';
import type { AgentInput, AgentResult, Specialist } from './types';

async function share({ tools, language }: AgentInput, reportId: string): Promise<AgentResult> {
  const { url } = await tools.use('shareReportLink', { reportId });
  return { reply: wording.reportLink[language](url), status: 'open', isPersonal: true };
}

/** Delivers reports after an identity check. It never says anything about what is in them. */
export const reports: Specialist = {
  id: 'reports',
  intents: ['report'],
  asks: ['identity'],
  async handle(input) {
    const { pending, answer, tools, language } = input;
    if (pending?.kind === 'identity' && pending.goal === 'report' && answer) {
      const checked = await checkWhoYouAre(input, pending);
      return checked === 'confirmed' ? share(input, pending.targetId) : checked;
    }
    const found = await tools.use('findReports', {});
    const ready = found.find((report) => report.ready);
    if (!ready) return found.length > 0 ? { reply: wording.reportProcessing[language]() } : undefined;
    if (await tools.use('isIdentityVerified', {})) return share(input, ready.reportId);
    return askWhoYouAre(input, { goal: 'report', targetId: ready.reportId });
  },
};
