import { EnvError, parseEnv, type Env } from '@carecrew/config';
import { createRuntime, databaseUrl, loadEnvFile, migrationsFolder, projectRoot } from '@carecrew/runtime';
import { migrateDatabase } from '@carecrew/store';

/** A problem the person at the keyboard can fix. Shown without technical details. */
class CommandError extends Error {}

const root = projectRoot();

function needPostgres(env: Env): void {
  if (env.STORE_PROVIDER !== 'postgres') throw new CommandError('Set STORE_PROVIDER=postgres and DATABASE_URL in .env first. The demo file needs no tables.');
}

const COMMANDS: Record<string, (env: Env) => Promise<void>> = {
  /** Creates or updates the tables. */
  migrate: async (env) => {
    needPostgres(env);
    await migrateDatabase({ url: databaseUrl(env, root), migrationsFolder: migrationsFolder(root) });
    console.log('The database tables are up to date.');
  },
  /** Fills an empty database with the invented demo clinics. */
  seed: async (env) => {
    if (!env.DEMO_MODE) throw new CommandError('Demo data is only added when DEMO_MODE=true in .env');
    const runtime = await createRuntime(env, root);
    console.log(`Ready. Clinics: ${(await runtime.store.clinicIds()).join(', ')}`);
    await runtime.close();
  },
};

/** The first cause, such as "connect ECONNREFUSED", is more useful than the failed query around it. */
function reasonOf(error: unknown): string {
  let first = error;
  while (first instanceof Error && first.cause !== undefined) first = first.cause;
  if (first instanceof AggregateError) first = first.errors[0];
  return first instanceof Error ? first.message : String(first);
}

async function main([name = '']: string[]): Promise<void> {
  const command = COMMANDS[name];
  if (!command) throw new CommandError(`Use one of: ${Object.keys(COMMANDS).join(', ')}`);
  loadEnvFile(root);
  await command(parseEnv(process.env));
}

main(process.argv.slice(2)).catch((error: unknown) => {
  if (error instanceof EnvError || error instanceof CommandError) console.error(error.message);
  else console.error(`This did not work: ${reasonOf(error)}`);
  process.exitCode = 1;
});
