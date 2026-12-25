import { describe, expect, it } from 'vitest';
import { emergencyReply, RED_FLAG_CATEGORIES, screenMessage, type PatientLanguage } from '../src/index';

const LANGUAGES: PatientLanguage[] = ['en', 'hi', 'hinglish'];

describe.each(LANGUAGES)('emergencyReply in %s', (language) => {
  it.each(RED_FLAG_CATEGORIES)('gives 112 and asks no questions for %s', (category) => {
    const reply = emergencyReply({ categories: [category], language });
    expect(reply).toContain('112');
    expect(reply).not.toMatch(/[?？]/);
  });

  it('adds both Tele-MANAS numbers for self-harm only', () => {
    const selfHarm = emergencyReply({ categories: ['breathing', 'self_harm'], language });
    expect(selfHarm).toContain('14416');
    expect(selfHarm).toContain('1-800-891-4416');
    expect(emergencyReply({ categories: ['chest_pain'], language })).not.toContain('14416');
  });

  it('adds clinic numbers without replacing 112 or repeating it', () => {
    const reply = emergencyReply({
      categories: ['chest_pain'],
      language,
      clinicNumbers: { emergency: '112', ambulance: '079 4000 0000' },
    });
    expect(reply).toContain('079 4000 0000');
    expect(reply.match(/112/g)).toHaveLength(1);
  });
});

it('goes from a self-harm message to the right guidance', () => {
  const { categories } = screenMessage('mujhe jeena nahi hai');
  expect(emergencyReply({ categories, language: 'hinglish' })).toMatch(/112[\s\S]*14416/);
});
