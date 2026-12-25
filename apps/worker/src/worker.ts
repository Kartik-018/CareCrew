import { EnvError, parseEnv } from '@carecrew/config';
import { createRuntime, loadEnvFile, log, logError, NotReadyError, startJobs } from '@carecrew/runtime';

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
  // The timer that checks for work does not keep the program open, so this one does.
  const alive = setInterval(() => undefined, 60_000);
  log('info', 'worker_started');
  const stop = async (signal: string) => {
    log('info', 'worker_stopping', { signal });
    await stopJobs();
    await runtime.close();
    clearInterval(alive);
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void stop(signal).catch(logError));
}

main().catch((error: unknown) => {
  if (error instanceof EnvError || error instanceof NotReadyError) console.error(error.message);
  else logError(error);
  process.exitCode = 1;
});
