import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '@carecrew/config';
import { HOUR_MS } from '@carecrew/core';
import { DEMO_CLINIC_ID, DEMO_PASSWORD } from '@carecrew/demo';
import { createClinic } from '@carecrew/office';
import { createRuntime, databaseUrl, NotReadyError, projectRoot, removeDemo, startJobs, type Runtime } from '../src/index';

const secrets = { ENCRYPTION_KEY: randomBytes(32).toString('base64'), AUTH_SECRET: 'x'.repeat(40) };
const root = projectRoot(import.meta.dirname);
let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-runtime-'));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const settings = [
  ['the encrypted file', () => ({ DATA_DIR: join(folder, 'json') })],
  ['PostgreSQL', () => ({ STORE_PROVIDER: 'postgres', DATABASE_URL: `pglite:${join(folder, 'pg')}` })],
] as const;

describe.each(settings)('the app on %s', (_name, extra) => {
  let runtime: Runtime;
  const start = () => createRuntime(parseEnv({ ...secrets, ...extra() }), root);
  beforeAll(async () => {
    runtime = await start();
  }, 60_000);
  afterAll(() => runtime.close());

  const clinic = () => runtime.store.forClinic(DEMO_CLINIC_ID);
  const book = async (from: string) => {
    for (const [step, text] of ['kal shaam ko skin doctor ka appointment chahiye', '1'].entries()) {
      await runtime.pipeline.receive({ clinicId: DEMO_CLINIC_ID, from, text, externalId: `${from}.${step}`, profileName: 'Demo Patient' });
    }
    const [patient] = await clinic().patients.list({ where: { phone: from } });
    return clinic().appointments.list({ where: { patientId: patient?.id ?? '' } });
  };

  it('starts with demo data, answers a patient and sends the reminder when it is due', async () => {
    expect(await clinic().patients.list()).not.toHaveLength(0);
    const visits = await book('+911000912345');
    expect(visits).toHaveLength(1);
    const before = (await clinic().messages.list({ where: { patientId: visits[0]!.patientId } })).length;
    await runtime.pipeline.queue.fastForward(runtime.clock, new Date(Date.parse(visits[0]!.startsAt) - HOUR_MS));
    const after = await clinic().messages.list({ where: { patientId: visits[0]!.patientId }, orderBy: 'sentAt' });
    expect(after.length).toBeGreaterThan(before);
  }, 30_000);

  it('keeps the data and the skipped time after a restart', async () => {
    const [count, time] = [(await clinic().messages.list()).length, runtime.clock.now().getTime()];
    await runtime.close();
    runtime = await start();
    expect(await clinic().messages.list()).toHaveLength(count);
    expect(runtime.clock.now().getTime()).toBeGreaterThan(Date.now() + HOUR_MS);
    expect(Math.abs(runtime.clock.now().getTime() - time)).toBeLessThan(3 * HOUR_MS);
  }, 30_000);

  it('starts the demo again without the added patient', async () => {
    await runtime.resetDemo();
    expect(await clinic().patients.list({ where: { phone: '+911000912345' } })).toEqual([]);
    expect(await clinic().patients.list()).not.toHaveLength(0);
    expect(Math.abs(runtime.clock.now().getTime() - Date.now())).toBeLessThan(5_000);
  }, 60_000);
});

describe.each(settings)('a real clinic on %s', (name, extra) => {
  it('never shares the app with the demo clinics', async () => {
    const real = parseEnv({ ...secrets, ...extra(), DEMO_MODE: 'false' });
    const start = () => createRuntime(real, root);
    await expect(start()).rejects.toThrow(NotReadyError);
    expect(await removeDemo(real, root)).toContain(DEMO_CLINIC_ID);
    expect(await removeDemo(real, root)).toEqual([]);
    const runtime = await start();
    expect(await runtime.store.clinicIds()).toEqual([]);
    // The demo password is public, so it must not open anything.
    expect(await runtime.auth.signIn({ email: 'admin@demo-clinic.example', password: DEMO_PASSWORD, from: name })).toMatchObject({ ok: false });

    const { clinicId, adminId } = await createClinic(runtime, { name: 'Real Example', kind: 'lab', city: 'City', address: 'Road 1', phone: '+911000000300', adminName: 'Uma Demo', adminEmail: 'uma@real.example' });
    const { link } = await runtime.auth.invite(clinicId, adminId);
    expect(await runtime.auth.setPassword(new URL(link ?? '').searchParams.get('token') ?? '', 'mango river 47 lamp')).toEqual({ ok: true });
    expect(await runtime.auth.signIn({ email: 'uma@real.example', password: 'mango river 47 lamp', from: name })).toMatchObject({ ok: true });
    await runtime.close();
  }, 60_000);
});

describe('settings', () => {
  it('finds the project folder from any folder inside it', async () => {
    expect(await readdir(root)).toContain('pnpm-workspace.yaml');
    expect(projectRoot(join(root, 'apps/web/src'))).toBe(root);
  });
  it('reads a pglite folder from the project folder and leaves other addresses alone', () => {
    expect(databaseUrl({ DATABASE_URL: 'pglite:data/pg' }, root)).toBe(`pglite:${join(root, 'data/pg')}`);
    expect(databaseUrl({ DATABASE_URL: 'postgres://host/db' }, root)).toBe('postgres://host/db');
  });
  it('adds demo data only in demo mode', async () => {
    const runtime = await createRuntime(parseEnv({ ...secrets, DEMO_MODE: 'false', DATA_DIR: join(folder, 'empty') }), root);
    expect(await runtime.store.clinicIds()).toEqual([]);
    await expect(runtime.resetDemo()).rejects.toThrow();
    await runtime.close();
  });
});

describe('startJobs', () => {
  it('goes on after an error, and stops only when the running work is finished', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let finished = 0;
    const runDueJobs = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      finished += 1;
      if (finished === 1) throw new Error('first check fails');
    });
    const stop = startJobs({ runDueJobs }, 30);
    await vi.waitFor(() => expect(finished).toBeGreaterThan(1));
    await stop();
    const count = finished;
    expect(runDueJobs).toHaveBeenCalledTimes(count);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(finished).toBe(count);
    vi.restoreAllMocks();
  });
});
