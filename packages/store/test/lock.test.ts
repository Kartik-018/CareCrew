import { spawn } from 'node:child_process';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Cipher } from '@carecrew/security';
import { JsonFileStore, StoreInUseError } from '../src/index';

const cipher = new Cipher(randomBytes(32).toString('base64'));
let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-lock-'));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

it('lets only one program use the file, and takes over after a crash', async () => {
  const [path, lock] = [join(folder, 'store.enc'), join(folder, 'store.lock')];
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const ended = new Promise((resolve) => other.once('exit', resolve));
  try {
    await writeFile(lock, String(other.pid));
    await expect(JsonFileStore.open(path, cipher)).rejects.toThrow(StoreInUseError);
    // Its lock is no longer renewed, so another program only happens to have the same number.
    const old = new Date(Date.now() - 60_000);
    await utimes(lock, old, old);
    await (await JsonFileStore.open(path, cipher)).close();
    expect(existsSync(lock)).toBe(false);
    await writeFile(lock, String(other.pid));
  } finally {
    other.kill();
    await ended;
  }
  const store = await JsonFileStore.open(path, cipher);
  expect(existsSync(lock)).toBe(true);
  await store.close();
});

it('lets go when the file cannot be read', async () => {
  const path = join(folder, 'damaged', 'store.enc');
  await (await JsonFileStore.open(path, cipher)).close();
  await writeFile(path, 'not encrypted');
  await expect(JsonFileStore.open(path, cipher)).rejects.toThrow();
  expect(existsSync(join(folder, 'damaged', 'store.lock'))).toBe(false);
});
