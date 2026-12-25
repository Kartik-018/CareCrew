import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cipher } from '@carecrew/security';
import { DiskFileStore, InMemoryStore, JsonFileStore, MemoryFileStore, OldDataError, type FileStore } from '../src/index';
import { patient, repositorySuite } from './repository-suite';

const cipher = new Cipher(randomBytes(32).toString('base64'));
let folder: string;
let count = 0;
const newPath = () => join(folder, String(++count), 'store.enc');

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'carecrew-store-'));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

repositorySuite('InMemoryStore', () => Promise.resolve(new InMemoryStore()));
repositorySuite('JsonFileStore', () => JsonFileStore.open(newPath(), cipher));

describe('JsonFileStore file', () => {
  it('keeps data after a restart and stores nothing readable', async () => {
    const path = newPath();
    const first = await JsonFileStore.open(path, cipher);
    await Promise.all(Array.from({ length: 50 }, (_, index) => first.forClinic('c1').patients.insert(patient(`p${index}`))));
    await first.close();
    const content = await readFile(path, 'utf8');
    expect(content).not.toMatch(/Demo|1000000001|patients/);
    const second = await JsonFileStore.open(path, cipher);
    expect(await second.forClinic('c1').patients.list()).toHaveLength(50);
    await second.close();
    expect(await readdir(join(path, '..'))).toEqual(['store.enc']);
  });

  it('refuses to open a damaged file or use the wrong key, and leaves the file alone', async () => {
    const path = newPath();
    const store = await JsonFileStore.open(path, cipher);
    await store.forClinic('c1').patients.insert(patient('p1'));
    await store.close();
    const before = await readFile(path, 'utf8');
    await expect(JsonFileStore.open(path, new Cipher(randomBytes(32).toString('base64')))).rejects.toThrow();
    expect(await readFile(path, 'utf8')).toBe(before);
    await writeFile(path, 'damaged');
    await expect(JsonFileStore.open(path, cipher)).rejects.toThrow();
  });

  it('stops on data from a different version, and only the demo may set it aside', async () => {
    const path = newPath();
    await (await JsonFileStore.open(path, cipher)).close();
    const old = cipher.encrypt(JSON.stringify({ patients: [patient('p1'), { id: 'p2', clinicId: 'c1' }], accounts: { user: [{ id: 'u1' }] } }), 'carecrew:json-store');
    await writeFile(path, old);
    await expect(JsonFileStore.open(path, cipher)).rejects.toThrow(OldDataError);
    expect(await readFile(path, 'utf8')).toBe(old);

    const kept: string[] = [];
    const store = await JsonFileStore.open(path, cipher, { onSetAside: (keptAs) => kept.push(keptAs) });
    expect(await store.forClinic('c1').patients.list()).toEqual([]);
    expect(store.accounts.tables.user).toEqual([]);
    await store.close();
    expect(await readFile(kept[0]!, 'utf8')).toBe(old);
  });
});

describe.each<[string, () => FileStore]>([
  ['memory', () => new MemoryFileStore()],
  ['disk', () => new DiskFileStore(join(newPath(), '../files'), cipher)],
])('files in %s', (_name, open) => {
  it('keeps files apart by clinic and refuses made-up keys', async () => {
    const files = open();
    const content = new Uint8Array([0, 255, 7, 13]);
    const key = await files.put('c1', content);
    expect(await files.get('c1', key)).toEqual(content);
    expect(await files.get('c2', key).catch(() => undefined)).toBeUndefined();
    expect(await files.get('c1', '../../etc/passwd')).toBeUndefined();
    await files.delete('c1', key);
    expect(await files.get('c1', key)).toBeUndefined();
  });
});
