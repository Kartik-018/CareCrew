import { HOUR_MS, istDayAt } from '@carecrew/core';
import { tokenize } from '@carecrew/safety';
import { formatRupees, wording } from '../wording';
import type { Specialist } from './types';

const MIN_TITLE_WORD = 3;

/** Answers from the clinic's own records only. */
export const frontDesk: Specialist = {
  id: 'front_desk',
  intents: ['greeting', 'thanks', 'fees', 'location', 'timings', 'services', 'insurance'],
  asks: [],
  async handle({ text, understanding, tools, language, doctors, now }) {
    const words = new Set(tokenize(text));
    const isNamed = (title: string) => tokenize(title).some((word) => word.length >= MIN_TITLE_WORD && words.has(word));
    /** The clinic's own entry, word for word. */
    const quote = (entry: { id: string; title: string; body: string; pricePaise?: number }) => ({
      reply: `${entry.title}${entry.pricePaise === undefined ? '' : ` (${formatRupees(entry.pricePaise)})`}: ${entry.body}`,
      quotes: { knowledgeIds: [entry.id] },
    });
    switch (understanding.intent) {
      case 'greeting':
        return { reply: wording.greeting[language]() };
      case 'thanks':
        return { reply: wording.thanks[language]() };
      case 'fees':
      case 'services': {
        const offers = await tools.use('lookupKnowledge', { kinds: ['service', 'package'] });
        const named = offers.filter((entry) => isNamed(entry.title));
        if (named.length === 1 && named[0] && !understanding.speciality) return quote(named[0]);
        if (understanding.intent === 'services') {
          if (offers.length === 0) return undefined;
          return { reply: wording.services[language](offers.map((entry) => `${entry.title}${entry.pricePaise === undefined ? '' : `: ${formatRupees(entry.pricePaise)}`}`).join('\n')) };
        }
        const matching = doctors.filter((item) => (understanding.doctorId ? item.id === understanding.doctorId : !understanding.speciality || item.speciality === understanding.speciality));
        if (matching.length === 0) return undefined;
        return { reply: matching.map((item) => wording.fee[language](item.name, formatRupees(item.feePaise))).join('\n') };
      }
      case 'insurance': {
        const insurers = await tools.use('lookupKnowledge', { kinds: ['insurance'] });
        const named = insurers.find((entry) => isNamed(entry.title));
        if (named) return quote(named);
        return insurers.length === 0 ? undefined : { reply: wording.insurers[language](insurers.map((entry) => entry.title).join('\n')) };
      }
      case 'location': {
        const parking = (await tools.use('lookupKnowledge', { kinds: ['faq'] })).find((entry) => isNamed(entry.title));
        if (parking) return quote(parking);
        const clinic = await tools.use('lookupClinic', {});
        return { reply: wording.address[language](clinic.name, clinic.address) };
      }
      case 'timings': {
        const clinic = await tools.use('lookupClinic', {});
        const dayName = new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });
        const todayIndex = new Date(now.getTime() + 5.5 * HOUR_MS).getUTCDay();
        const hours = clinic.hours.map((item) => `${dayName.format(istDayAt(now, item.weekday - todayIndex, 12))}: ${item.open} - ${item.close}`);
        return { reply: wording.hours[language](clinic.name, hours.join('\n')) };
      }
      default:
        return undefined;
    }
  },
};
