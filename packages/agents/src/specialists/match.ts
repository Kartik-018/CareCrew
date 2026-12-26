import { inEnglish, tokenize } from '@carecrew/safety';
import { formatRupees } from '../wording';

/** An entry from what the clinic has written about itself. */
interface Entry {
  id: string;
  title: string;
  body: string;
  pricePaise?: number;
}

const MIN_TITLE_WORD = 3;
/** "cancel" is enough to find the entry "Cancellation". */
const MIN_WORD_START = 5;
/** Words that many tests and packages share, so they do not say which one is meant. */
const SHARED_WORDS: ReadonlySet<string> = new Set(tokenize('test tests checkup package packages profile scan scans health full complete body blood count sample lab list insurance'));

/** The words of a message, with common Hindi words in English, because clinics usually write their lists in English. */
export const wordsIn = (text: string): ReadonlySet<string> => new Set(wordList(text));
const wordList = (text: string) => inEnglish(tokenize(text.replace(/\bcheck[\s-]up/gi, 'checkup')));
export const mentionsTests = (words: ReadonlySet<string>): boolean => [...words].some((word) => SHARED_WORDS.has(word));

/** "Complete blood count (CBC)" has two names. */
const namesIn = (title: string) => title.split(/[(),/;]/).map((name) => wordList(name).filter((word) => word.length >= MIN_TITLE_WORD));

/**
 * The entries that fit a message, best first. Several when the message names more than one or does not say which one,
 * none when nothing fits.
 */
export function bestMatches<Item extends Pick<Entry, 'title'>>(entries: readonly Item[], words: ReadonlySet<string>): Item[] {
  const isIn = (word: string) => words.has(word) || words.has(`${word}s`) || [...words].some((other) => other.length >= MIN_WORD_START && word.startsWith(other));
  const scored = entries.map((entry) => {
    const names = namesIn(entry.title);
    const found = names.flat().filter(isIn);
    const own = found.filter((word) => !SHARED_WORDS.has(word));
    const isWhole = names.some((name) => (name.length > 1 || names.length === 1) && name.length > 0 && name.every(isIn));
    return { entry, own, score: own.length > 0 || isWhole ? own.length * 10 + found.length : 0 };
  });
  const best = Math.max(0, ...scored.map(({ score }) => score));
  if (best === 0) return [];
  const closest = scored.filter(({ score }) => score === best);
  const covered = new Set(closest.flatMap(({ own }) => own));
  // In "sugar test and CBC" one name fits better than the other, but both are meant.
  const also = scored.filter(({ own, score }) => score < best && own.some((word) => !covered.has(word)));
  return [...closest, ...also].map(({ entry }) => entry);
}

const priceOf = ({ pricePaise }: Pick<Entry, 'pricePaise'>) => (pricePaise === undefined ? undefined : formatRupees(pricePaise));

/** The clinic's own entry, word for word. */
export function quote(entry: Entry) {
  const price = priceOf(entry);
  return { reply: `${entry.title}${price === undefined ? '' : ` (${price})`}: ${entry.body}`, quotes: { knowledgeIds: [entry.id] } };
}

export const listOf = (entries: readonly Entry[]): string => entries.map((entry) => [entry.title, priceOf(entry)].filter((part) => part !== undefined).join(': ')).join('\n');
