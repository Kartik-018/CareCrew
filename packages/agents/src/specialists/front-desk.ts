import { istDateKey, toIst } from '@carecrew/core';
import { tokenize } from '@carecrew/safety';
import { hoursText } from '../opening-hours';
import { formatRupees, wording } from '../wording';
import { bestMatches, listOf, mentionsTests, quote, wordsIn } from './match';
import { isOpen, type Specialist } from './types';

const DOCTOR_WORDS = tokenize('doctor doctors dr डॉक्टर');
/** When the clinic has not written about one of these, a person answers. A list of other tests would not help. */
const CERTAIN_TESTS = tokenize('xray ultrasound sonography ecg eeg echo tmt mri ct cbc thyroid sugar lipid vitamin diabetes dengue malaria mammography vaccination vaccine urine home collection');
const PAYMENT_WORDS = wordsIn('payment pay upi card cash');
/** More doctors than this would make a message nobody reads. */
const MAX_DOCTORS_LISTED = 5;

/** Answers from the clinic's own records only. */
export const frontDesk: Specialist = {
  id: 'front_desk',
  intents: ['greeting', 'thanks', 'noted', 'language', 'person', 'link_problem', 'contact', 'policy', 'fees', 'location', 'timings', 'services', 'book_test', 'doctor_gender', 'insurance', 'pay_how'],
  asks: [],
  async handle({ text, understanding, tools, language, doctors, now, pending }) {
    const words = wordsIn(text);
    switch (understanding.intent) {
      case 'greeting':
      case 'language':
        return { reply: wording.greeting[language]() };
      case 'thanks':
        return { reply: wording.thanks[language]() };
      case 'noted':
        return { reply: wording.noted[language]() };
      case 'person':
        return { needsStaff: 'The patient would like to talk to a person. Please call or write to them' };
      case 'link_problem':
        return { needsStaff: 'A link, a form or a code does not work for the patient. Please help them' };
      case 'contact': {
        const { name, phone } = await tools.use('lookupClinic', {});
        return { reply: wording.phone[language](name, phone) };
      }
      case 'policy': {
        const [entry] = bestMatches(await tools.use('lookupKnowledge', { kinds: ['policy', 'faq'] }), words);
        return entry && quote(entry);
      }
      case 'fees':
      case 'services': {
        const offers = await tools.use('lookupKnowledge', { kinds: ['service', 'package'] });
        const named = understanding.speciality ? [] : bestMatches(offers, words);
        if (named.length === 1 && named[0]) return quote(named[0]);
        if (understanding.intent === 'services' || named.length > 1 || (!understanding.speciality && (mentionsTests(words) || CERTAIN_TESTS.some((word) => words.has(word))))) {
          const listed = named.length > 0 ? named : offers;
          if (listed.length === 0 || (named.length === 0 && CERTAIN_TESTS.some((word) => words.has(word)))) return undefined;
          return { reply: wording.services[language](listOf(listed)), quotes: { knowledgeIds: listed.map((entry) => entry.id) } };
        }
        // While the patient chooses a time, "fees?" is about that doctor.
        const chosen = pending?.kind === 'slot_choice' && isOpen(pending, now) && !understanding.speciality ? pending.doctorId : understanding.doctorId;
        const matching = doctors.filter((item) => (chosen ? item.id === chosen : !understanding.speciality || item.speciality === understanding.speciality));
        if (matching.length === 0) return undefined;
        return { reply: matching.map((item) => wording.fee[language](item.name, formatRupees(item.feePaise))).join('\n') };
      }
      case 'book_test': {
        const [offer, another] = bestMatches(await tools.use('lookupKnowledge', { kinds: ['service', 'package'] }), words);
        const needsStaff = 'The patient would like to book a test, a package or a sample collection. Please agree a time with them';
        return offer && !another ? { ...quote(offer), needsStaff } : { needsStaff };
      }
      case 'doctor_gender':
        return { needsStaff: 'The patient would like to see a woman or a man. Please help them choose a doctor' };
      case 'insurance': {
        const insurers = await tools.use('lookupKnowledge', { kinds: ['insurance'] });
        const [named] = bestMatches(insurers, words);
        if (named) return quote(named);
        return insurers.length === 0 ? undefined : { reply: wording.insurers[language](insurers.map((entry) => entry.title).join('\n')) };
      }
      case 'pay_how': {
        const [entry] = bestMatches(await tools.use('lookupKnowledge', { kinds: ['faq', 'policy'] }), PAYMENT_WORDS);
        return entry && quote(entry);
      }
      case 'location': {
        const [parking] = bestMatches(await tools.use('lookupKnowledge', { kinds: ['faq'] }), words);
        if (parking) return quote(parking);
        // Without an entry about it, the address would not answer the question.
        if (words.has('parking')) return undefined;
        const clinic = await tools.use('lookupClinic', {});
        return { reply: wording.address[language](clinic.name, clinic.address) };
      }
      case 'timings': {
        const day = understanding.window?.from;
        const weekday = day && toIst(day).weekday;
        const asked = doctors.filter((item) => (understanding.doctorId ? item.id === understanding.doctorId : understanding.speciality ? item.speciality === understanding.speciality : DOCTOR_WORDS.some((word) => words.has(word))));
        if (asked.length > 0 && asked.length <= MAX_DOCTORS_LISTED) {
          const none = wording.notAvailable[language]();
          const blocks = asked.map((item) => {
            const isAway = day !== undefined && item.leaveDays.includes(istDateKey(day));
            const times = isAway ? [] : item.sessions.map(({ weekday: sessionDay, hours }) => ({ weekday: sessionDay, ...hours }));
            return wording.hours[language](item.name, hoursText(times, language, now, none, weekday));
          });
          return { reply: blocks.join('\n\n') };
        }
        const clinic = await tools.use('lookupClinic', {});
        const times = clinic.hours.map((item) => ({ weekday: item.weekday, start: item.open, end: item.close }));
        return { reply: wording.hours[language](clinic.name, hoursText(times, language, now, wording.closed[language](), weekday)) };
      }
      default:
        return undefined;
    }
  },
};
