import { readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';

const RENEW_MS = 10_000;
/** Older locks were left behind by a program that crashed, or by a restart of the computer. */
const STALE_MS = 45_000;

export class StoreInUseError extends Error {
  constructor() {
    super('Another CareCrew program is using this data, probably the running app. Stop it first');
    this.name = 'StoreInUseError';
  }
}

async function isHeld(path: string): Promise<boolean> {
  try {
    const [holder, { mtimeMs }] = [Number(await readFile(path, 'utf8')), await stat(path)];
    if (holder === process.pid || Date.now() - mtimeMs > STALE_MS) return false;
    // Sends nothing. It only fails when there is no such program.
    process.kill(holder, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Keeps a second program away from a file that only one may use. Returns how to let go. */
export async function takeLock(path: string): Promise<() => Promise<void>> {
  if (await isHeld(path)) throw new StoreInUseError();
  await writeFile(path, String(process.pid));
  const renewal = setInterval(() => void utimes(path, new Date(), new Date()).catch(() => undefined), RENEW_MS);
  renewal.unref();
  return async () => {
    clearInterval(renewal);
    await rm(path, { force: true });
  };
}
