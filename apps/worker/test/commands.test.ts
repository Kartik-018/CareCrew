import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseEnv, type Env } from '@carecrew/config';
import { createClinic } from '@carecrew/office';
import { createRuntime, projectRoot, type Runtime } from '@carecrew/runtime';
import { exportData, importData } from '../src/data';
import { checkData, checkServices, type Finding } from '../src/doctor';

const root = projectRoot(import.meta.dirname);
const secrets = { ENCRYPTION_KEY: randomBytes(32).toString('base64'), AUTH_SECRET: 'x'.repeat(40) };
let folder: string;
let said: string[];
const envFor = (name: string, more: Record<string, string> = {}): Env => parseEnv({ ...secrets, DATA_DIR: join(folder, name), DEMO_MODE: 'false', ...more });
const kinds = (findings: readonly Finding[]) => findings.map((finding) => finding.kind);

async function inside<Result>(env: Env, work: (runtime: Runtime) => Promise<Result>): Promise<Result> {
  const runtime = await createRuntime(env, root);
  try {
    return await work(runtime);
  } finally {
    await runtime.close();
  }
}

const newClinic = { name: 'Test Clinic', kind: 'clinic', city: 'Pune', address: '1 Test Road', phone: '+911000000001', adminName: 'Asha Test', adminEmail: 'asha@test.example' } as const;
let backup: string;
let clinicId: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-commands-'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const env = envFor('first');
  ({ clinicId } = await inside(env, (runtime) => createClinic(runtime, newClinic)));
  await exportData(env, ['--to', join(folder, 'backups')]);
  backup = join(folder, 'backups', (await readdir(join(folder, 'backups')))[0]!);
});
beforeEach(() => {
  said = [];
  vi.spyOn(console, 'log').mockImplementation((text: string) => void said.push(text));
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => rm(folder, { recursive: true, force: true }));

describe('moving a clinic', () => {
  it('saves an encrypted file named after the clinic', async () => {
    expect(backup).toMatch(new RegExp(`carecrew-${clinicId}-\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.enc$`));
    expect(await readFile(backup, 'utf8')).not.toContain('Test Clinic');
  });

  it('brings it to an empty server, where the administrator gets a link', async () => {
    const env = envFor('second');
    await importData(env, ['--from', backup]);
    expect(said.join('\n')).toMatch(/Test Clinic is back[^]*Give this link to Asha Test[^]*http:\/\/localhost:3000\//);
    await inside(env, async ({ store }) => {
      expect(await store.forClinic(clinicId).staff.list()).toMatchObject([{ name: 'Asha Test', role: 'admin', active: true }]);
      const actions = (await store.forClinic(clinicId).auditLog.list()).map((entry) => [entry.actor.kind, entry.detail]);
      expect(actions).toContainEqual(['system', expect.stringContaining('put back, from the command line')]);
    });
  });

  it('replaces a clinic only when that is confirmed', async () => {
    const env = envFor('first');
    await inside(env, ({ store }) => store.forClinic(clinicId).clinics.update(clinicId, { city: 'Nashik' }));
    const city = () => inside(env, async ({ store }) => (await store.forClinic(clinicId).clinics.get(clinicId))?.city);
    await expect(importData(env, ['--from', backup])).rejects.toThrow(/Nothing was changed.*--yes/);
    expect(await city()).toBe('Nashik');
    await importData(env, ['--from', backup, '--yes']);
    expect(await city()).toBe('Pune');
  });

  it('explains a missing file, a damaged file, another key and a mix with the demo', async () => {
    const env = envFor('third');
    const damaged = join(folder, 'damaged.enc');
    await writeFile(damaged, `${(await readFile(backup, 'utf8')).slice(0, -8)}AAAAAAA=`);
    await expect(importData(env, [])).rejects.toThrow('--from');
    await expect(importData(env, ['--from', join(folder, 'nothing.enc')])).rejects.toThrow('There is no file');
    await expect(importData(env, ['--from', damaged])).rejects.toThrow('cannot be opened');
    await expect(importData(envFor('fourth', { ENCRYPTION_KEY: randomBytes(32).toString('base64') }), ['--from', backup])).rejects.toThrow('another ENCRYPTION_KEY');
    await expect(importData(envFor('demo', { DEMO_MODE: 'true' }), ['--from', backup])).rejects.toThrow('real clinic');
    await expect(exportData(env, [])).rejects.toThrow('no clinic here yet');
    await expect(exportData(envFor('first'), ['--clinic', 'other'])).rejects.toThrow('There is no clinic "other"');
  });
});

describe('doctor', () => {
  const look = (env: Env, isAppRunning = false) => checkData(env, root, isAppRunning);

  it('says what a new folder needs, without making it', async () => {
    expect(await look(envFor('new', { DEMO_MODE: 'true' }))).toMatchObject([{ kind: 'ok' }]);
    expect(await look(envFor('new'))).toMatchObject([{ kind: 'fix', how: expect.stringContaining('clinic:create') as string }]);
    expect(await readdir(folder)).not.toContain('new');
  });

  it('opens the data, and notices another key, a mix with the demo and a running app', async () => {
    expect(await look(envFor('first'))).toMatchObject([{ kind: 'ok', text: 'Clinics: 1' }]);
    expect(await look(envFor('first', { ENCRYPTION_KEY: randomBytes(32).toString('base64') }))).toMatchObject([{ kind: 'fix', text: expect.stringContaining('another ENCRYPTION_KEY') as string }]);
    await inside(envFor('demo', { DEMO_MODE: 'true' }), () => Promise.resolve());
    expect(await look(envFor('demo'))).toMatchObject([{ kind: 'fix', how: expect.stringContaining('demo:remove') as string }]);
    expect(await look(envFor('first'), true)).toMatchObject([{ kind: 'ok', text: 'The running app reaches its data' }]);
  });

  it('checks a database: another key, and one that does not answer', async () => {
    const env = envFor('unused', { STORE_PROVIDER: 'postgres', DATABASE_URL: `pglite:${join(folder, 'pg')}`, DEMO_MODE: 'true' });
    await inside(env, () => Promise.resolve());
    expect(await look(env)).toMatchObject([{ kind: 'ok', text: expect.stringContaining('demo-clinic') as string }]);
    expect(await look({ ...env, ENCRYPTION_KEY: randomBytes(32).toString('base64') })).toMatchObject([{ kind: 'fix', text: expect.stringContaining('another ENCRYPTION_KEY') as string }]);
    expect(await look({ ...env, DATABASE_URL: 'postgres://nobody:nothing@localhost:1/none' })).toMatchObject([{ kind: 'fix', text: expect.stringContaining('ECONNREFUSED') as string }]);
  }, 60_000);

  it('says which services are real, and which only need to be switched on', () => {
    expect(kinds(checkServices(envFor('x', { DEMO_MODE: 'true' })))).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    const text = checkServices(envFor('x', { ANTHROPIC_API_KEY: 'test-key', SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'a', MSG91_TEMPLATE_ID: 'b' })).map((finding) => finding.text).join('\n');
    expect(text).toContain('LLM_PROVIDER=anthropic switches it on');
    expect(text).toContain('SMS is real. Test it with "pnpm check:sms"');
    expect(text).toContain('should use PostgreSQL');
    expect(text).not.toContain('test-key');
  });
});
