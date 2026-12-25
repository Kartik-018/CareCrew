import { describe, expect, it } from 'vitest';
import { Concept, tokenize, typedWords } from '../src/text';

describe('Concept', () => {
  it('matches phrases, alternatives and word endings in normal spelling', () => {
    const concept = new Concept('chest pain', 'khoon|blood beh*');
    expect(concept.find(tokenize('bahut khoooon behta hai, chest pain'))).toEqual([
      { start: 1, end: 2 },
      { start: 4, end: 5 },
    ]);
  });

  it('rejects a long word list that contains a stray space', () => {
    expect(() => new Concept('a|b|c|d|e|f|g|h|i|two words')).toThrow(/Split this/);
  });
});

it('keeps typed words lined up with matching words', () => {
  const text = 'Aankhein LAAL ho gayi, 3 weeks!';
  expect(typedWords(text)).toEqual(['aankhein', 'laal', 'ho', 'gayi', '3', 'weeks']);
  expect(tokenize(text)).toHaveLength(6);
});
