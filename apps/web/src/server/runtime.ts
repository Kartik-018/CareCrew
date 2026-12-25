import 'server-only';
import { parseEnv } from '@carecrew/config';
import { createRuntime, startJobs, type Runtime } from '@carecrew/runtime';

export { SERVICES, type Runtime, type ServiceName } from '@carecrew/runtime';

// The dev server reloads modules, so the one running copy is kept on the global object.
const holder = globalThis as typeof globalThis & { carecrew?: Promise<Runtime> };

async function start(): Promise<Runtime> {
  const runtime = await createRuntime(parseEnv(process.env));
  if (runtime.env.JOB_RUNNER === 'web') startJobs(runtime);
  return runtime;
}

export function getRuntime(): Promise<Runtime> {
  holder.carecrew ??= start().catch((error: unknown) => {
    holder.carecrew = undefined;
    throw error;
  });
  return holder.carecrew;
}
