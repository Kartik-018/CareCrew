import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { staffText } from '../src/i18n/staff-text';

const packages = join(import.meta.dirname, '../../../packages');
const read = (path: string) => readFileSync(join(packages, path), 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)|Error\(/.test(line));
const filesIn = (folder: string) => readdirSync(join(packages, folder)).filter((name) => name.endsWith('.ts')).map((name) => `${folder}/${name}`);
const textsIn = (line: string) => [...line.matchAll(/(['`])((?:\\.|(?!\1).)*)\1/g)].map((match) => (match[2] ?? '').replace(/\$\{[^}]*\}/g, '7').replaceAll("\\'", "'"));
const isHindi = (text: string) => /[\u0900-\u097f]/.test(text);

/** Whole sentences in the files where agents and rules write for staff. The SMS reminder is for patients and has its own Hindi. */
const notes = ['safety/src/supervisor.ts', 'channels/src/channel.ts', 'agents/src/pipeline.ts', 'agents/src/outbox.ts', 'agents/src/outreach.ts', ...filesIn('agents/src/specialists')]
  .flatMap(read)
  .flatMap(textsIn)
  .filter((text) => /^[A-Z][A-Za-z0-9]* .*[a-z]/.test(text) && text.split(' ').length > 2 && !text.startsWith('Reminder from'));
/** What is written in the activity record. */
const records = [...filesIn('office/src'), ...filesIn('auth/src')]
  .flatMap(read)
  .filter((line) => /audit\(|detail: /.test(line))
  .flatMap(textsIn)
  .filter((text) => /^[A-Z]/.test(text));

describe('notes for staff', () => {
  it('finds the notes in the code', () => {
    expect(notes.length).toBeGreaterThan(25);
    expect(records.length).toBeGreaterThan(20);
  });

  it.each([...new Set([...notes, ...records])])('has Hindi for: %s', (text) => {
    expect(isHindi(staffText('hi', text))).toBe(true);
    expect(staffText('en', text)).toBe(text);
  });

  it('puts values into the sentence, and translates several reasons at once', () => {
    expect(staffText('hi', 'The patient sent a voice message, which CareCrew cannot open. Please call them if they do not write')).toContain('वॉइस मैसेज भेजा है');
    expect(staffText('hi', 'Mentions a medicine. Says what a result means')).toBe('दवा का नाम या ज़िक्र है। जाँच के नतीजे का मतलब बताता है');
  });

  it('leaves what a person wrote as it is', () => {
    expect(staffText('hi', 'Called the family. All fine.')).toBe('Called the family. All fine.');
    expect(staffText('hi', 'constructor')).toBe('constructor');
  });
});
