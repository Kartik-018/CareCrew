import { logError } from './log';
import type { Runtime } from './runtime';

const CHECK_MS = 15_000;

/** Checks for due work again and again. The returned function stops it after the work that is running now. */
export function startJobs(runtime: Pick<Runtime, 'runDueJobs'>, checkMs: number = CHECK_MS): () => Promise<void> {
  let current: Promise<void> = Promise.resolve();
  const check = () => {
    current = runtime.runDueJobs().catch(logError);
  };
  check();
  const timer = setInterval(check, checkMs);
  // The checks alone must not keep a program open.
  timer.unref();
  return async () => {
    clearInterval(timer);
    await current;
  };
}
