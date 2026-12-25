import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Cipher } from '@carecrew/security';
import { DiskFileStore } from './files';
import { takeLock } from './lock';
import { InMemoryStore, type Snapshot } from './memory';

const CONTEXT = 'carecrew:json-store';

/** Sign-in records hold real dates, which JSON turns into text. Clinic records keep their dates as text. */
function parse(content: string): Partial<Snapshot> {
  const snapshot = JSON.parse(content) as Partial<Snapshot>;
  for (const row of Object.values(snapshot.accounts ?? {}).flat()) {
    for (const [field, value] of Object.entries(row)) if (field.endsWith('At') && typeof value === 'string') row[field] = new Date(value);
  }
  return snapshot;
}

/** Zero-setup store for demo mode. The whole file is encrypted. Only one program can have it open. */
export class JsonFileStore extends InMemoryStore {
  readonly #path: string;
  readonly #cipher: Cipher;
  #writing: Promise<void> = Promise.resolve();
  #queued: Promise<void> | undefined;
  #release: () => Promise<void> = () => Promise.resolve();

  private constructor(path: string, cipher: Cipher) {
    super(new DiskFileStore(join(dirname(path), 'files'), cipher));
    this.#path = path;
    this.#cipher = cipher;
  }

  static async open(path: string, cipher: Cipher): Promise<JsonFileStore> {
    const store = new JsonFileStore(path, cipher);
    await mkdir(dirname(path), { recursive: true });
    store.#release = await takeLock(join(dirname(path), 'store.lock'));
    try {
      store.restore(await store.#read());
    } catch (error) {
      await store.#release();
      throw error;
    }
    return store;
  }

  async #read(): Promise<Partial<Snapshot>> {
    let content: string;
    try {
      content = await readFile(this.#path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw error;
    }
    // A file that cannot be decrypted stops the app. Starting empty would overwrite the clinic's data.
    return parse(this.#cipher.decrypt(content, CONTEXT));
  }

  /** Resolves once the change is on disk. Changes made while a save is running share the next save. */
  protected override changed(): Promise<void> {
    this.#queued ??= this.#writing
      .catch(() => undefined)
      .then(() => {
        this.#queued = undefined;
        this.#writing = this.#save();
        return this.#writing;
      });
    return this.#queued;
  }

  override async close(): Promise<void> {
    await this.#queued;
    await this.#writing;
    await this.#release();
  }

  /** Writes a new file and then swaps it in, so a crash cannot leave half a file. */
  async #save(): Promise<void> {
    const temporary = `${this.#path}.tmp`;
    await writeFile(temporary, this.#cipher.encrypt(JSON.stringify(this.snapshot()), CONTEXT), { mode: 0o600 });
    await rename(temporary, this.#path);
  }
}
