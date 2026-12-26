import { describe, expect, it } from 'vitest';
import { EnvError, parseEnv, REQUIRED_KEYS } from '../src/index';

const base = {
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  AUTH_SECRET: 'x'.repeat(40),
};

function problemsOf(source: Record<string, string | undefined>): readonly string[] {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvError) return error.problems;
    throw error;
  }
  return [];
}

describe('parseEnv', () => {
  it('uses mocks for every external service by default', () => {
    expect(parseEnv(base)).toMatchObject({
      STORE_PROVIDER: 'json',
      LLM_PROVIDER: 'mock',
      CHANNEL_PROVIDER: 'simulated',
      EMAIL_PROVIDER: 'mock',
      SMS_PROVIDER: 'mock',
      DEMO_MODE: true,
    });
  });

  it('treats blank values as not set', () => {
    expect(parseEnv({ ...base, ANTHROPIC_API_KEY: '', LLM_PROVIDER: ' ' }).LLM_PROVIDER).toBe('mock');
  });

  it('lets a real clinic use only a protected address', () => {
    expect(problemsOf({ ...base, DEMO_MODE: 'false', APP_URL: 'http://care.clinic.example' })).toEqual([expect.stringContaining('APP_URL must start with https://')]);
    expect(problemsOf({ ...base, DEMO_MODE: 'false', APP_URL: 'https://care.clinic.example' })).toEqual([]);
    expect(problemsOf({ ...base, DEMO_MODE: 'false', APP_URL: 'http://localhost:3000' })).toEqual([]);
    expect(problemsOf({ ...base, ERROR_WEBHOOK_URL: 'http://chat.example/hook' })).toEqual([expect.stringContaining('ERROR_WEBHOOK_URL must be')]);
  });

  it('reads a certificate that was pasted as one line', () => {
    expect(parseEnv({ ...base, DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----' }).DATABASE_CA_CERT?.split('\n')).toHaveLength(3);
  });

  it('explains how to create missing secrets', () => {
    const problems = problemsOf({});
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('pnpm run setup');
  });

  it('rejects an encryption key of the wrong length', () => {
    expect(problemsOf({ ...base, ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') })).toHaveLength(1);
  });

  it.each(REQUIRED_KEYS)('names every missing key when $variable=$value', ({ variable, value, keys }) => {
    const problems = problemsOf({ ...base, [variable]: value });
    expect(problems).toHaveLength(keys.length);
    for (const key of keys) expect(problems.some((problem) => problem.startsWith(`${key} is missing`))).toBe(true);
  });

  it('accepts a real service once its keys are set', () => {
    const env = parseEnv({ ...base, STORE_PROVIDER: 'postgres', DATABASE_URL: 'postgres://localhost:5433/carecrew' });
    expect(env.STORE_PROVIDER).toBe('postgres');
  });

  it('lets a separate worker run only on a database that both programs can reach', () => {
    const worker = { ...base, JOB_RUNNER: 'worker', STORE_PROVIDER: 'postgres' };
    expect(parseEnv({ ...worker, DATABASE_URL: 'postgres://localhost:5433/carecrew' }).JOB_RUNNER).toBe('worker');
    expect(problemsOf({ ...worker, DATABASE_URL: 'pglite:data/postgres' })).toHaveLength(1);
    expect(problemsOf({ ...base, JOB_RUNNER: 'worker' })).toHaveLength(1);
  });

  it('needs both Google values or neither', () => {
    expect(problemsOf({ ...base, GOOGLE_CLIENT_ID: 'id' })).toHaveLength(1);
    expect(problemsOf({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' })).toHaveLength(0);
  });

  it('never prints a secret in an error', () => {
    const secret = 'short-secret-value';
    expect(problemsOf({ ...base, AUTH_SECRET: secret, ENCRYPTION_KEY: secret }).join('\n')).not.toContain(secret);
  });
});
