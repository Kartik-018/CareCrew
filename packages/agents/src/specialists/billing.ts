import { formatRupees, wording } from '../wording';
import type { Specialist } from './types';

const MAX_LINKS = 3;

/** Shares what is due and how to pay. Discounts are only ever drafted for staff to approve. */
export const billing: Specialist = {
  id: 'billing',
  intents: ['payment', 'discount', 'claim'],
  asks: [],
  async handle({ understanding, tools, language }) {
    if (understanding.intent === 'discount') return { reply: wording.discountDraft[language]() };
    if (understanding.intent === 'claim') {
      const status = await tools.use('claimStatus', {});
      return status && { reply: wording[`claim_${status}`][language](), isPersonal: true };
    }
    const dues = await tools.use('listDues', {});
    if (dues.length === 0) return { reply: wording.noDues[language]() };
    const lines: string[] = [];
    // What each bill is for is left out, because it can say something about the patient's health.
    for (const due of dues.slice(0, MAX_LINKS)) {
      const { url } = await tools.use('createPaymentLink', { invoiceId: due.invoiceId });
      lines.push(wording.dues[language](formatRupees(due.amountPaise), url));
    }
    return { reply: lines.join('\n'), isPersonal: true };
  },
};
