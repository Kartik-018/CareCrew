import { describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import hi from '../messages/hi.json';

const keysOf = (value: object, path = ''): string[] =>
  Object.entries(value).flatMap(([key, item]) => (typeof item === 'object' ? keysOf(item as object, `${path}${key}.`) : [`${path}${key}`]));

describe('screen text', () => {
  it('has the same lines in English and Hindi', () => {
    expect(keysOf(hi).sort()).toEqual(keysOf(en).sort());
  });

  it('has no empty lines', () => {
    expect(JSON.stringify([en, hi])).not.toContain('""');
  });
});
