/** "seeene" and "sene" become the same word, which absorbs most Hinglish spelling differences. */
function collapseLetters(text: string): string {
  return text.replace(/([a-z])\1+/g, '$1');
}

function cleanText(text: string): string {
  return collapseLetters(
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
      .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966)),
  );
}

export function tokenize(text: string): string[] {
  return cleanText(text)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .split(' ')
    .filter(Boolean);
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
      phrase.split(' ').map((part) => {
        const test: WordTest = { exact: new Set(), prefixes: [] };
        for (const option of part.split('|')) {
          const word = cleanText(option.replace('*', ''));
          if (option.endsWith('*')) test.prefixes.push(word);
          else test.exact.add(word);
        }
        return test;
      }),
    );
  }

  /** Start and end (inclusive) of every match, in order. */
  find(tokens: readonly string[]): { start: number; end: number }[] {
    const found: { start: number; end: number }[] = [];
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
