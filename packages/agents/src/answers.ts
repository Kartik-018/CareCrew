import { ageOn, istDateKey, type Pending } from '@carecrew/core';

/** What the patient said in reply to a question an agent asked. */
export type Answer =
  | { kind: 'code'; code: string }
  | { kind: 'birth_date'; birthDate: string }
  | { kind: 'child'; name: string; birthDate: string }
  | { kind: 'rating'; rating: number }
  | { kind: 'comment'; text: string };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE = /(?<![\d/.-])(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/. ](\d{1,2}|[a-z]{3,9})[-/., ]+(\d{4}|\d{2}))(?![\d/.-])/i;
const OLDEST_YEARS = 120;

const plainDigits = (text: string) => text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));

/** Finds a date of birth, day first as written in India, and returns the text around it. */
export function findBirthDate(text: string, now: Date): { birthDate: string; rest: string } | undefined {
  const plain = plainDigits(text);
  const match = DATE.exec(plain);
  if (!match) return undefined;
  const monthText = (match[2] ?? match[5] ?? '').toLowerCase();
  const month = /^\d+$/.test(monthText) ? Number(monthText) : MONTHS.indexOf(monthText.slice(0, 3)) + 1;
  const day = Number(match[3] ?? match[4]);
  let year = Number(match[1] ?? match[6]);
  if (year < 100) year += year + 2000 > now.getUTCFullYear() ? 1900 : 2000;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  const birthDate = date.toISOString().slice(0, 10);
  if (birthDate > istDateKey(now) || ageOn(birthDate, now) > OLDEST_YEARS) return undefined;
  return { birthDate, rest: `${plain.slice(0, match.index)} ${plain.slice(match.index + match[0].length)}`.trim() };
}

const CODE = /^\s*(?:(?:otp|code)\s*(?:is|hai|:|-)?\s*)?(\d{3})\s?(\d{3})\s*$/i;
const RATING = /^\s*([1-5])\s*(?:\/\s*5|stars?|out of 5)?\s*[.!]*\s*$/i;
const LETTERS = /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,60}$/u;

/**
 * Reads a message as the answer to the open question. The whole message must fit, so nothing else in it can be missed.
 * A comment is the exception: the caller decides whether a free message is one.
 */
export function readAnswer(pending: Pending, text: string, now: Date): Answer | undefined {
  switch (pending.kind) {
    case 'identity':
      if (pending.step === 'birth_date') {
        const found = findBirthDate(text, now);
        return found && /^(?:dob|date of birth|janam|is|hai|:|-|\s)*$/i.test(found.rest) ? { kind: 'birth_date', birthDate: found.birthDate } : undefined;
      }
      return readCode(text);
    case 'guardian_code':
      return readCode(text);
    case 'child_details': {
      const found = findBirthDate(text, now);
      const name = found?.rest.replace(/\b(name|naam|dob|date of birth|born|on|is|hai|and|aur)\b/gi, ' ').replace(/[,:;\s]+/g, ' ').trim();
      return found && name !== undefined && LETTERS.test(name) && name.split(' ').length <= 4 ? { kind: 'child', name, birthDate: found.birthDate } : undefined;
    }
    case 'rating': {
      const rating = RATING.exec(plainDigits(text))?.[1] ?? (/^\s*(?:⭐️?|★){1,5}\s*$/u.test(text) ? String([...text].filter((letter) => letter === '⭐' || letter === '★').length) : undefined);
      return rating === undefined ? undefined : { kind: 'rating', rating: Number(rating) };
    }
    default:
      return undefined;
  }
}

function readCode(text: string): Answer | undefined {
  const match = CODE.exec(plainDigits(text));
  return match ? { kind: 'code', code: `${match[1]}${match[2]}` } : undefined;
}
