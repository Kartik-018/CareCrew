import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Env } from '@carecrew/config';
import type { Cipher } from '@carecrew/security';
import { JsonFileStore, PostgresStore, type Store } from '@carecrew/store';
import { logError } from './log';

/**
 * The project folder. The web app, the worker and the commands start in different folders inside it. The comments stop
 * the build from packing the whole project because of these lines.
 */
export function projectRoot(from: string = process.cwd()): string {
  for (let folder = resolve(/* turbopackIgnore: true */ from); ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'pnpm-workspace.yaml'))) return folder;
    if (dirname(folder) === folder) return resolve(/* turbopackIgnore: true */ from);
  }
}

/** Reads `.env` from the project folder. Values that are already set win, so a server can use its own settings. */
export function loadEnvFile(root: string = projectRoot()): void {
  const path = join(root, '.env');
  if (existsSync(path)) process.loadEnvFile(path);
}

export const migrationsFolder = (root: string): string => join(root, 'packages/store/migrations');

/** "pglite:data/postgres" in `.env` means a folder in the project, wherever the program was started. */
export function databaseUrl({ DATABASE_URL = '' }: Pick<Env, 'DATABASE_URL'>, root: string): string {
  const folder = /^pglite:(.+)$/.exec(DATABASE_URL)?.[1];
  return folder === undefined ? DATABASE_URL : `pglite:${resolve(root, folder)}`;
}

export function openStore(env: Env, cipher: Cipher, root: string): Promise<Store> {
  if (env.STORE_PROVIDER === 'postgres') return PostgresStore.open({ url: databaseUrl(env, root), cipher, migrationsFolder: migrationsFolder(root), ca: env.DATABASE_CA_CERT, onError: logError });
  const onSetAside = env.DEMO_MODE ? (keptAs: string) => console.warn(`The demo starts again, because its data came from a different version. The old data is in ${keptAs}`) : undefined;
  return JsonFileStore.open(join(resolve(root, env.DATA_DIR ?? 'data'), 'store.enc'), cipher, { onSetAside });
}
