import 'server-only';
import { connection } from 'next/server';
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

export async function getRuntime(): Promise<Runtime> {
  // Waits for a visitor. Next.js also runs pages while it builds them, and that must not open the clinic's data.
  await connection();
  holder.carecrew ??= start().catch((error: unknown) => {
    holder.carecrew = undefined;
    throw error;
  });
  return holder.carecrew;
}
