import 'server-only';
import { join } from 'node:path';
import { Pipeline } from '@carecrew/agents';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { parseEnv, type Env } from '@carecrew/config';
import { AdjustableClock } from '@carecrew/core';
import { DEMO_CLINIC_ID, seedDemo } from '@carecrew/demo';
import { Cipher } from '@carecrew/security';
import { JsonFileStore, type Store } from '@carecrew/store';

export interface Runtime {
  env: Env;
  store: Store;
  clock: AdjustableClock;
  pipeline: Pipeline;
}

const JOB_CHECK_MS = 15_000;
// The dev server reloads modules, so the one running copy is kept on the global object.
const holder = globalThis as typeof globalThis & { carecrew?: Promise<Runtime> };

function logError(error: unknown): void {
  // Error messages can contain patient text, so only the type is logged.
  console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), error: error instanceof Error ? error.name : 'unknown' }));
}

/** If time was skipped before a restart, carry on from there, so nothing appears to happen in the future. */
async function resumeClock(store: Store, clock: AdjustableClock): Promise<void> {
  const { agentRuns } = store.forClinic(DEMO_CLINIC_ID);
  const [latest] = await agentRuns.list({ descending: true, limit: 1 });
  if (latest && new Date(latest.createdAt) > clock.now()) clock.advanceTo(new Date(latest.createdAt));
}

async function start(): Promise<Runtime> {
  const env = parseEnv(process.env);
  if (env.STORE_PROVIDER !== 'json' || env.CHANNEL_PROVIDER !== 'simulated') {
    throw new Error('Only the demo services are built so far. Set STORE_PROVIDER=json and CHANNEL_PROVIDER=simulated in .env');
  }
  const store = await JsonFileStore.open(join(env.DATA_DIR ?? join(process.cwd(), '../../data'), 'store.enc'), new Cipher(env.ENCRYPTION_KEY));
  const clock = new AdjustableClock();
  if (env.DEMO_MODE) {
    await seedDemo(store, clock);
    await resumeClock(store, clock);
  }
  const pipeline = new Pipeline({ store, clock, channel: new SimulatedWhatsAppChannel(), onError: logError });
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    pipeline.queue
      .runDue()
      .catch(logError)
      .finally(() => (running = false));
  }, JOB_CHECK_MS).unref();
  return { env, store, clock, pipeline };
}

export function getRuntime(): Promise<Runtime> {
  holder.carecrew ??= start().catch((error: unknown) => {
    holder.carecrew = undefined;
    throw error;
  });
  return holder.carecrew;
}
