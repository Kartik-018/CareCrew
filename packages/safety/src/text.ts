/** "seeene" and "sene" become the same word, which absorbs most Hinglish spelling differences. */
function collapseLetters(text: string): string {
  return text.replace(/([a-z])\1+/g, '$1');
}

function cleanText(text: string): string {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
      .replace(/['’‘`]/g, '')
      .normalize('NFD')
      // Remove Latin accents and the Devanagari nukta, and treat chandrabindu as anusvara.
      .replace(/[\u0300-\u036F\u093C]/g, '')
      .replace(/\u0901/g, '\u0902')
      .normalize('NFC')
      .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  );
}

/** What a message of emoji alone means. Any other emoji, such as a crying face, is left for a person to read. */
const EMOJI: readonly (readonly [RegExp, string])[] = [
  [/[\u{1F44D}\u{1F44C}\u{2705}\u{1F197}]/gu, 'ok'],
  [/[\u{1F64F}\u{2764}\u{1F60A}\u{1F642}\u{1F600}\u{1F603}\u{1F604}\u{1F44F}\u{1F389}]/gu, 'thanks'],
  [/\u{1F44B}/gu, 'hello'],
];
/** Skin tones, joiners and spaces around an emoji. */
const EMOJI_EXTRAS = /[\u{1F3FB}-\u{1F3FF}]|\u{FE0F}|\u{200D}|[\s.!]/gu;

/** Turns a message from a patient that is only emoji, such as a thumbs-up, into words. Other messages stay as they are. */
export function readEmoji(text: string): string {
  if (/[\p{L}\p{N}]/u.test(text)) return text;
  const words = EMOJI.filter(([emoji]) => text.search(emoji) >= 0).map(([, word]) => word);
  const rest = EMOJI.reduce((left, [emoji]) => left.replace(emoji, ''), text).replace(EMOJI_EXTRAS, '');
  return rest === '' ? words.join(' ') : text;
}

/** Words as the person typed them, apart from case and accents. Same length and order as `tokenize`. */
export function typedWords(text: string): string[] {
  return cleanText(text)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .split(' ')
    .filter(Boolean);
}

/** Words ready for matching. */
export function tokenize(text: string): string[] {
  return typedWords(text).map(collapseLetters);
}

/** Every common way of writing "not", for use inside phrases. */
export const NOT = 'not|no|cant|cannot|unable|dont|doesnt|isnt|wont|nahi|nahin|nahe|nhi|nai|नहीं|नही';
const MAX_OPTIONS_IN_PHRASE = 8;

/** Position of a match in a list of words. Both ends are inclusive. */
export interface Span {
  start: number;
  end: number;
}

type WordTest = { exact: Set<string>; prefixes: string[] };

function matchesWord(test: WordTest, word: string | undefined): boolean {
  if (word === undefined) return false;
  return test.exact.has(word) || test.prefixes.some((prefix) => word.startsWith(prefix));
}

/**
 * A set of phrases with one meaning. In a phrase, `a|b` means either word and `bleed*` any ending.
 * Phrases are cleaned the same way as messages, so they can be written in normal spelling.
 */
export class Concept {
  readonly #phrases: WordTest[][];

  constructor(...phrases: string[]) {
    this.#phrases = phrases.map((phrase) =>
      phrase.split(' ').map((part, _index, parts) => {
        const test: WordTest = { exact: new Set(), prefixes: [] };
        const options = part.split('|');
        // A long word list with a stray space would silently become one phrase that never matches.
        if (parts.length > 1 && part !== NOT && options.length > MAX_OPTIONS_IN_PHRASE) {
          throw new Error(`Split this into a word list and a separate phrase: "${phrase.slice(0, 60)}"`);
        }
        for (const option of options) {
          const word = collapseLetters(cleanText(option.replace('*', '')));
          if (option.endsWith('*')) test.prefixes.push(word);
          else test.exact.add(word);
        }
        return test;
      }),
    );
  }

  /** Every match, in order. */
  find(tokens: readonly string[]): Span[] {
    const found: Span[] = [];
    tokens.forEach((_, start) => {
      for (const phrase of this.#phrases) {
        if (phrase.every((test, offset) => matchesWord(test, tokens[start + offset]))) {
          found.push({ start, end: start + phrase.length - 1 });
        }
      }
    });
    return found;
  }

  isIn(tokens: readonly string[]): boolean {
    return this.find(tokens).length > 0;
  }
}

/** Matches of the first concept that have every other concept within a number of words. */
export function findNear(tokens: readonly string[], within: number, concepts: readonly Concept[]): Span[] {
  const [first, ...others] = concepts.map((concept) => concept.find(tokens));
  if (!first || others.some((spans) => spans.length === 0)) return [];
  return first.filter((anchor) =>
    others.every((spans) => spans.some((span) => span.start - anchor.end <= within && anchor.start - span.end <= within)),
  );
}
