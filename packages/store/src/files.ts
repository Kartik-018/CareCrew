import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Cipher } from '@carecrew/security';
import type { FileStore } from './types';

/** Keys are made here and never by a user, so anything else is refused before it can reach the disk. */
const KEY = /^[0-9a-f-]{36}$/;
const contextOf = (clinicId: string, key: string) => `file:${clinicId}:${key}`;

export class MemoryFileStore implements FileStore {
  readonly #files: Map<string, Uint8Array>;

  constructor(files: readonly { clinicId: string; key: string; content: Uint8Array }[] = []) {
    this.#files = new Map(files.map(({ clinicId, key, content }) => [contextOf(clinicId, key), new Uint8Array(content)]));
  }

  put(clinicId: string, content: Uint8Array): Promise<string> {
    const key = randomUUID();
    this.#files.set(contextOf(clinicId, key), content.slice());
    return Promise.resolve(key);
  }

  get(clinicId: string, key: string): Promise<Uint8Array | undefined> {
    return Promise.resolve(this.#files.get(contextOf(clinicId, key))?.slice());
  }

  delete(clinicId: string, key: string): Promise<void> {
    this.#files.delete(contextOf(clinicId, key));
    return Promise.resolve();
  }
}

/** One encrypted file per document. A file copied to another clinic or key cannot be opened. */
export class DiskFileStore implements FileStore {
  readonly #folder: string;
  readonly #cipher: Cipher;

  constructor(folder: string, cipher: Cipher) {
    this.#folder = folder;
    this.#cipher = cipher;
  }

  async put(clinicId: string, content: Uint8Array): Promise<string> {
    const key = randomUUID();
    await mkdir(this.#folder, { recursive: true });
    const path = this.#path(key);
    await writeFile(`${path}.tmp`, this.#cipher.encrypt(Buffer.from(content).toString('base64'), contextOf(clinicId, key)), { mode: 0o600 });
    await rename(`${path}.tmp`, path);
    return key;
  }

  async get(clinicId: string, key: string): Promise<Uint8Array | undefined> {
    if (!KEY.test(key)) return undefined;
    try {
      return new Uint8Array(Buffer.from(this.#cipher.decrypt(await readFile(this.#path(key), 'utf8'), contextOf(clinicId, key)), 'base64'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async delete(clinicId: string, key: string): Promise<void> {
    if ((await this.get(clinicId, key)) !== undefined) await rm(this.#path(key), { force: true });
  }

  #path(key: string): string {
    return join(this.#folder, `${key}.enc`);
  }
}
