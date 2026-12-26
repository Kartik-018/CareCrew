import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { EnvError, parseEnv, REQUIRED_KEYS, type Env } from '@carecrew/config';
import { databaseUrl, isDemoClinic, migrationsFolder, projectRoot } from '@carecrew/runtime';
import { Cipher } from '@carecrew/security';
import { JsonFileStore, OldDataError, OldTablesError, PostgresStore, StoreInUseError, type Store } from '@carecrew/store';
import { reasonOf } from './reason';

/** The second half of `pnpm run doctor`: settings, data and services. The first half is `scripts/doctor.mjs`. */

export interface Finding {
  kind: 'ok' | 'note' | 'fix';
  text: string;
  /** What to do about it. */
  how?: string;
}
const ok = (text: string): Finding => ({ kind: 'ok', text });
const note = (text: string): Finding => ({ kind: 'note', text });
const fix = (text: string, how: string): Finding => ({ kind: 'fix', text, how });

const WRONG_KEY = 'Put back the ENCRYPTION_KEY this data was written with. Without it the data cannot be read. For an empty start, choose another DATA_DIR or database.';

async function checkClinics(env: Env, store: Store): Promise<Finding[]> {
  const clinicIds = await store.clinicIds();
  // Reads one encrypted name of each clinic, which fails with another key.
  for (const id of clinicIds) await store.forClinic(id).staff.list({ limit: 1 });
  if (env.DEMO_MODE) return [ok(clinicIds.length === 0 ? 'The demo clinics are made when the app starts' : `Clinics: ${clinicIds.join(', ')}`)];
  if (clinicIds.some(isDemoClinic)) return [fix('This data still holds the invented demo clinics.', 'Run "pnpm demo:remove" once.')];
  return [clinicIds.length === 0 ? fix('There is no clinic yet.', 'Run "pnpm clinic:create", or "pnpm data:import" if you have a backup.') : ok(`Clinics: ${clinicIds.length}`)];
}

/** Opens the data without changing it. Unlike the app, it never sets an old demo file aside. */
export async function checkData(env: Env, root: string, isAppRunning: boolean): Promise<Finding[]> {
  const cipher = new Cipher(env.ENCRYPTION_KEY);
  const url = databaseUrl(env, root);
  const isServer = env.STORE_PROVIDER === 'postgres' && !url.startsWith('pglite:');
  const place = env.STORE_PROVIDER === 'json' ? join(resolve(root, env.DATA_DIR ?? 'data'), 'store.enc') : url.replace(/^pglite:/, '');
  if (!isServer) {
    if (isAppRunning) return [ok('The running app reaches its data')];
    if (!existsSync(place)) return [env.DEMO_MODE ? ok('The demo data is made when the app starts') : fix('There is no clinic yet.', 'Run "pnpm clinic:create", or "pnpm data:import" if you have a backup.')];
  }
  let store: Store | undefined;
  try {
    store = env.STORE_PROVIDER === 'json' ? await JsonFileStore.open(place, cipher) : await PostgresStore.open({ url, cipher, migrationsFolder: migrationsFolder(root), ca: env.DATABASE_CA_CERT });
    return [...(isServer ? [ok('The database answers, and its tables are up to date')] : []), ...(await checkClinics(env, store))];
  } catch (error) {
    if (error instanceof StoreInUseError) return [note('Another CareCrew program is using the data, so it was not checked')];
    if (error instanceof OldTablesError) return [fix('The database answers, but its tables are missing or old.', 'Run "pnpm db:migrate"')];
    if (error instanceof OldDataError) {
      return [env.DEMO_MODE ? note('The demo data is from a different version. The app sets it aside and starts with new data') : fix(error.message, 'Use the version of CareCrew that wrote it, and move the clinic with "pnpm data:export" and "pnpm data:import".')];
    }
    const reason = reasonOf(error);
    if (/decrypt|authenticate/i.test(reason)) return [fix('The data was written with another ENCRYPTION_KEY.', WRONG_KEY)];
    return [fix(`The data cannot be opened: ${reason}`, isServer ? 'Check DATABASE_URL in .env, and that the database is running.' : 'Check that the folder can be read, or put a backup back with "pnpm data:import".')];
  } finally {
    await store?.close();
  }
}

/** Each service, whether it is real, and how to check it. */
const SERVICES = [
  { variable: 'CHANNEL_PROVIDER', real: 'WhatsApp is real', played: 'WhatsApp is simulated', check: 'check:whatsapp' },
  { variable: 'LLM_PROVIDER', real: 'AI is real', played: 'AI is off. The rules answer', check: 'check:llm' },
  { variable: 'EMAIL_PROVIDER', real: 'Email is real', played: 'Email is simulated', check: 'check:email' },
  { variable: 'SMS_PROVIDER', real: 'SMS is real', played: 'SMS is simulated', check: 'check:sms' },
] as const;

export function checkServices(env: Env): Finding[] {
  const findings = SERVICES.map(({ variable, real, played, check }): Finding => {
    const { value, keys } = REQUIRED_KEYS.find((rule) => rule.variable === variable)!;
    if (env[variable] === value) return ok(`${real}. Test it with "pnpm ${check}"`);
    return keys.every((key) => env[key] !== undefined) ? note(`${played}, although its keys are set. ${variable}=${value} switches it on`) : ok(played);
  });
  findings.push(env.STORE_PROVIDER === 'postgres' ? ok('Data is kept in PostgreSQL') : ok('Data is kept in an encrypted file'));
  if (env.JOB_RUNNER === 'worker') findings.push(note('Reminders and other planned work need the worker: "pnpm worker"'));
  if (!env.DEMO_MODE && env.STORE_PROVIDER === 'json') findings.push(note('A real clinic should use PostgreSQL. See "database" in BROWSER_SETUP.md'));
  return findings;
}

function show(title: string, findings: readonly Finding[]): void {
  console.log(`\n${title}`);
  for (const { kind, text, how } of findings) console.log(`  ${kind === 'fix' ? 'FIX ' : kind.padEnd(4)}  ${text}${how === undefined ? '' : `\n        ${how}`}`);
}

/** Ends with an error if something needs fixing, so that a script can notice. */
export async function doctor(source: Record<string, string | undefined>, args: string[]): Promise<void> {
  let env: Env;
  try {
    env = parseEnv(source);
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    show('Settings', error.problems.map((problem) => fix(problem, 'Change it in .env')));
    process.exitCode = 1;
    return;
  }
  const data = await checkData(env, projectRoot(), args.includes('--app-is-running'));
  show('Settings', [ok(`The .env file is valid. ${env.DEMO_MODE ? 'This is the demo' : 'This is for a real clinic'}`)]);
  show('Data', data);
  show('Services', checkServices(env));
  if (data.some((finding) => finding.kind === 'fix')) process.exitCode = 1;
}
