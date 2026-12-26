import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import type { Env } from '@carecrew/config';
import { istDateKey } from '@carecrew/core';
import { exportClinic, importClinic } from '@carecrew/office';
import { createRuntime, isDemoClinic, projectRoot, type Runtime } from '@carecrew/runtime';
import { openBackup } from '@carecrew/store';
import { z } from 'zod';
import { CommandError } from './command-error';

/** Encrypted copies of whole clinics, and putting one back. */

const root = projectRoot();
/** pnpm starts commands in the project folder. This is where the person typed the command. */
const pathOf = (path: string): string => resolve(process.env['INIT_CWD'] ?? '.', path);
const say = (text: string) => console.log(text);

async function withRuntime(env: Env, work: (runtime: Runtime) => Promise<void>): Promise<void> {
  const runtime = await createRuntime(env, root);
  try {
    await work(runtime);
  } finally {
    await runtime.close();
  }
}

/** One file for each clinic. An older file is never written over. */
export async function exportData(env: Env, args: string[]): Promise<void> {
  const { clinic, to } = parseArgs({ args, options: { clinic: { type: 'string' }, to: { type: 'string' } } }).values;
  const folder = to === undefined ? join(root, 'data/backups') : pathOf(to);
  await withRuntime(env, async (runtime) => {
    const all = await runtime.store.clinicIds();
    if (all.length === 0) throw new CommandError('There is no clinic here yet.');
    if (clinic !== undefined && !all.includes(clinic)) throw new CommandError(`There is no clinic "${clinic}". Use one of: ${all.join(', ')}`);
    await mkdir(folder, { recursive: true });
    const now = runtime.clock.now();
    const time = `${istDateKey(now)}-${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now).replaceAll(':', '')}`;
    for (const clinicId of clinic === undefined ? all : [clinic]) {
      const path = join(folder, `carecrew-${clinicId}-${time}.enc`);
      await writeFile(path, await exportClinic(runtime, clinicId), { mode: 0o600, flag: 'wx' });
      say(`Saved ${path}`);
    }
    say('Copy it to another place. It holds patient data, encrypted, and only opens with the ENCRYPTION_KEY from this .env file.');
  });
}

async function isAgreed(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await terminal.question(`${question} Type "yes" to go on: `)).trim().toLowerCase() === 'yes';
  } finally {
    terminal.close();
  }
}

/** Puts one clinic back, or brings it to a new server. */
export async function importData(env: Env, args: string[]): Promise<void> {
  const { from, yes } = parseArgs({ args, options: { from: { type: 'string' }, yes: { type: 'boolean' } } }).values;
  if (from === undefined) throw new CommandError('Add --from and the path of the backup file.');
  const content = await readFile(pathOf(from), 'utf8').catch(() => {
    throw new CommandError(`There is no file ${pathOf(from)}`);
  });
  await withRuntime(env, async (runtime) => {
    const backup = openBackup(content, runtime.cipher);
    if (!backup) throw new CommandError('This file cannot be opened. It is damaged, is not a backup, or was made with another ENCRYPTION_KEY than the one in .env.');
    const { clinicId } = backup;
    if (isDemoClinic(clinicId) !== env.DEMO_MODE) {
      throw new CommandError(env.DEMO_MODE ? 'This is the backup of a real clinic. Set DEMO_MODE=false first, because a real clinic must not share the app with the demo.' : 'This is a backup of the demo. It only fits an app with DEMO_MODE=true.');
    }
    const name = backup.records.clinics[0]?.name ?? clinicId;
    const isHere = (await runtime.store.clinicIds()).includes(clinicId);
    if (isHere && !yes && !(await isAgreed(`This replaces everything in ${name} with the backup from ${backup.madeAt}.`))) {
      throw new CommandError(`Nothing was changed. To replace everything in ${name} with the backup from ${backup.madeAt}, add --yes`);
    }
    await importClinic(runtime, backup).catch((error: unknown) => {
      throw error instanceof z.ZodError ? new CommandError('This backup is from a different version of CareCrew, and this version cannot read it. Nothing was changed.') : error;
    });
    say(`${name} is back, as it was at ${backup.madeAt}.`);
    await inviteFirst(runtime, clinicId);
  });
}

/** Passwords are not part of a backup. On a new server an administrator gets a link first, and can then invite the others. */
async function inviteFirst({ auth, store }: Runtime, clinicId: string): Promise<void> {
  const admins = (await store.forClinic(clinicId).staff.list({ where: { role: 'admin' } })).filter((person) => person.active);
  const [first] = admins;
  if (!first || !(await Promise.all(admins.map((person) => auth.isEmailFree(person.email, undefined)))).every(Boolean)) return;
  const { link } = await auth.invite(clinicId, first.id);
  say(link ? `Give this link to ${first.name}. It works once, for 3 days:\n${link}` : `${first.name} gets an email with a link to choose a password.`);
  say('The other staff can sign in after an administrator has sent them a new link in Settings, under Staff.');
}
