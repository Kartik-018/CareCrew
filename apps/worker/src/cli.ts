import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { EnvError, parseEnv, type Env } from '@carecrew/config';
import { createClinic, newClinicSchema, type NewClinic } from '@carecrew/office';
import { clinicOfNumber, createRuntime, databaseUrl, loadEnvFile, migrationsFolder, NotReadyError, projectRoot, removeDemo } from '@carecrew/runtime';
import { migrateDatabase, OldDataError, OldTablesError, StoreInUseError, WrongKeyError } from '@carecrew/store';
import { checkEmail, checkSms, checkWhatsAppKeys, connectWhatsAppNumber } from './checks';
import { CommandError } from './command-error';
import { exportData, importData } from './data';
import { doctor } from './doctor';
import { reasonOf } from './reason';

const root = projectRoot();

function needPostgres(env: Env): void {
  if (env.STORE_PROVIDER !== 'postgres') throw new CommandError('Set STORE_PROVIDER=postgres and DATABASE_URL in .env first. The demo file needs no tables.');
}

const QUESTIONS: Record<keyof NewClinic, { flag: string; question: string; hint: string }> = {
  name: { flag: 'name', question: 'Clinic name', hint: 'must not be empty' },
  kind: { flag: 'kind', question: 'Type (clinic or lab)', hint: 'must be "clinic" or "lab"' },
  city: { flag: 'city', question: 'City', hint: 'must not be empty' },
  address: { flag: 'address', question: 'Address', hint: 'must not be empty' },
  phone: { flag: 'phone', question: 'Phone number that patients call', hint: 'must be 10 digits, or start with a country code such as +91' },
  adminName: { flag: 'admin-name', question: "First administrator's name", hint: 'must not be empty' },
  adminEmail: { flag: 'admin-email', question: "First administrator's email", hint: 'must be an email address' },
};

/** Takes the answers from the command line, and asks for the rest if someone is there to answer. */
async function askForClinic(args: string[]): Promise<NewClinic> {
  const { values } = parseArgs({ args, options: Object.fromEntries(Object.values(QUESTIONS).map(({ flag }) => [flag, { type: 'string' as const }])) });
  const terminal = process.stdin.isTTY ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
  const answers: Record<string, string> = {};
  try {
    for (const [field, { flag, question, hint }] of Object.entries(QUESTIONS)) {
      let answer = values[flag] ?? (await terminal?.question(`${question}: `));
      if (answer === undefined) throw new CommandError(`Add --${flag} "..."`);
      while (!newClinicSchema.shape[field as keyof NewClinic].safeParse(answer).success) {
        if (!terminal) throw new CommandError(`--${flag} ${hint}`);
        answer = await terminal.question(`This ${hint}. ${question}: `);
      }
      answers[field] = answer;
    }
  } finally {
    terminal?.close();
  }
  return newClinicSchema.parse(answers);
}

const COMMANDS: Record<string, (env: Env, args: string[]) => Promise<void>> = {
  /** Creates or updates the tables. */
  migrate: async (env) => {
    needPostgres(env);
    await migrateDatabase({ url: databaseUrl(env, root), migrationsFolder: migrationsFolder(root), ca: env.DATABASE_CA_CERT });
    console.log('The database tables are up to date.');
  },
  /** Fills an empty database with the invented demo clinics. */
  seed: async (env) => {
    if (!env.DEMO_MODE) throw new CommandError('Demo data is only added when DEMO_MODE=true in .env');
    const runtime = await createRuntime(env, root);
    console.log(`Ready. Clinics: ${(await runtime.store.clinicIds()).join(', ')}`);
    await runtime.close();
  },
  /** Takes the invented clinics out, so that a real clinic can start. */
  'remove-demo': async (env) => {
    if (env.DEMO_MODE) throw new CommandError('Set DEMO_MODE=false in .env first. In demo mode the demo clinics would come back.');
    const removed = await removeDemo(env, root);
    console.log(removed.length === 0 ? 'There are no demo clinics here.' : `Removed: ${removed.join(', ')}`);
  },
  /** Creates a real clinic and prints a link with which its administrator chooses a password. */
  'create-clinic': async (env, args) => {
    if (env.DEMO_MODE) throw new CommandError('Set DEMO_MODE=false in .env first. A real clinic must not share the app with the demo.');
    const runtime = await createRuntime(env, root);
    try {
      const clinic = await askForClinic(args);
      if (!(await runtime.auth.isEmailFree(clinic.adminEmail, undefined))) throw new CommandError(`${clinic.adminEmail} already belongs to someone at another clinic here.`);
      const { clinicId, adminId } = await createClinic(runtime, clinic);
      const { link } = await runtime.auth.invite(clinicId, adminId);
      console.log(`\n${clinic.name} is ready.`);
      console.log(link ? `Give this link to ${clinic.adminName}. It works once, for 3 days:\n${link}` : `${clinic.adminName} gets an email with a link to choose a password.`);
    } finally {
      await runtime.close();
    }
  },
  /** Sends the wording WhatsApp does not have yet, and reads its decisions. The Templates page can do the same. */
  'sync-templates': async (env) => {
    const runtime = await createRuntime(env, root);
    try {
      const { templateSync, store } = runtime;
      if (!templateSync) throw new CommandError('Set CHANNEL_PROVIDER=whatsapp and its keys in .env first.');
      const clinicId = await clinicOfNumber(env, store);
      const { submitted, refused, isBusy } = await templateSync.submit(clinicId, 'all');
      const changed = isBusy ? 0 : await templateSync.refresh(clinicId);
      const templates = await store.forClinic(clinicId).templates.list();
      console.log(`Sent: ${submitted}. Refused: ${refused}. Changed: ${changed}. Approved: ${templates.filter((item) => item.approval === 'approved').length} of ${templates.length}.`);
      if (isBusy) throw new CommandError('WhatsApp did not answer every time. Run this again in a few minutes for the rest.');
    } finally {
      await runtime.close();
    }
  },
  'export-data': exportData,
  'import-data': importData,
  'connect-whatsapp': connectWhatsAppNumber,
  'check-whatsapp': checkWhatsAppKeys,
  'check-email': checkEmail,
  'check-sms': checkSms,
};

async function main([name = '', ...args]: string[]): Promise<void> {
  const command = COMMANDS[name];
  if (!command && name !== 'doctor') throw new CommandError(`Use one of: ${[...Object.keys(COMMANDS), 'doctor'].join(', ')}`);
  loadEnvFile(root);
  // The only command that also runs with wrong settings, because it explains them.
  if (!command) return doctor(process.env, args);
  // pnpm passes on the "--" that people type before their options.
  await command(parseEnv(process.env), args[0] === '--' ? args.slice(1) : args);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  if ([EnvError, CommandError, NotReadyError, OldDataError, OldTablesError, StoreInUseError, WrongKeyError].some((Known) => error instanceof Known)) console.error((error as Error).message);
  else console.error(`This did not work: ${reasonOf(error)}`);
  process.exitCode = 1;
});
