import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from '@carecrew/config';
import { createRuntime, loadEnvFile, log, logError, startJobs } from '@carecrew/runtime';

/** Docker looks at the age of this file to see whether the worker still works. See docker-compose.yml. */
const SIGN_OF_LIFE = join(tmpdir(), 'carecrew-worker');

/** Runs planned work, such as reminders, apart from the web app. Several can run at once: each job goes to one of them. */
async function main(): Promise<void> {
  loadEnvFile();
  const env = parseEnv(process.env);
  if (env.JOB_RUNNER !== 'worker') {
    log('info', 'worker_not_needed', { reason: 'The web app runs planned work. Set JOB_RUNNER=worker and STORE_PROVIDER=postgres to use this worker' });
    return;
  }
  const runtime = await createRuntime(env);
  const stopJobs = startJobs(runtime);
  const showLife = () => void runtime.health().then(() => writeFile(SIGN_OF_LIFE, ''), logError);
  showLife();
  // This timer also keeps the program open. The one that checks for work does not.
  const alive = setInterval(showLife, 30_000);
  log('info', 'worker_started');
  const stop = async (signal: string) => {
    log('info', 'worker_stopping', { signal });
    await stopJobs();
    await runtime.close();
    clearInterval(alive);
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop(signal).catch(logError));
}

// Node.js would print the whole error, which can hold patient data. The pause leaves time to tell the team's chat.
process.on('uncaughtException', (error) => {
  logError(error);
  setTimeout(() => process.exit(1), 5_000);
});

main().catch((error: unknown) => {
  logError(error);
  process.exitCode = 1;
});
