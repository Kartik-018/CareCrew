import 'server-only';
import { join } from 'node:path';
import { Pipeline, type Services } from '@carecrew/agents';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import { parseEnv, type Env } from '@carecrew/config';
import { AdjustableClock } from '@carecrew/core';
import { DEMO_CLINIC_ID, seedDemo } from '@carecrew/demo';
import { AnthropicLlmProvider, MockLlmProvider, type LlmProvider } from '@carecrew/llm';
import { MockSmsSender } from '@carecrew/notify';
import { PublicLinks } from '@carecrew/office';
import { Cipher } from '@carecrew/security';
import { JsonFileStore, type Store } from '@carecrew/store';

export interface Runtime {
  env: Env;
  store: Store;
  clock: AdjustableClock;
  pipeline: Pipeline;
  links: PublicLinks;
  /** Codes sent in demo mode, shown on the simulator phone. */
  demoSms: MockSmsSender;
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

function createLlm({ LLM_PROVIDER, ANTHROPIC_API_KEY, ANTHROPIC_MODEL, USD_TO_INR }: Env): LlmProvider {
  if (LLM_PROVIDER === 'mock' || ANTHROPIC_API_KEY === undefined) return new MockLlmProvider();
  return new AnthropicLlmProvider({ apiKey: ANTHROPIC_API_KEY, model: ANTHROPIC_MODEL, usdToInr: USD_TO_INR });
}

async function start(): Promise<Runtime> {
  const env = parseEnv(process.env);
  if (env.STORE_PROVIDER !== 'json' || env.CHANNEL_PROVIDER !== 'simulated') {
    throw new Error('Only the demo services are built so far. Set STORE_PROVIDER=json and CHANNEL_PROVIDER=simulated in .env');
  }
  const cipher = new Cipher(env.ENCRYPTION_KEY);
  const store = await JsonFileStore.open(join(env.DATA_DIR ?? join(process.cwd(), '../../data'), 'store.enc'), cipher);
  const clock = new AdjustableClock();
  const demoSms = new MockSmsSender();
  const services: Services = { store, clock, cipher, channel: new SimulatedWhatsAppChannel(), sms: demoSms, llm: createLlm(env), appUrl: env.APP_URL, onError: logError };
  if (env.DEMO_MODE) {
    await seedDemo(services);
    await resumeClock(store, clock);
  }
  const pipeline = new Pipeline(services);
  for (const clinicId of await store.clinicIds()) await pipeline.outreach.scheduleCleanUp(clinicId);
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    pipeline.queue
      .runDue()
      .catch(logError)
      .finally(() => (running = false));
  }, JOB_CHECK_MS).unref();
  return { env, store, clock, pipeline, links: new PublicLinks(services, pipeline), demoSms };
}

export function getRuntime(): Promise<Runtime> {
  holder.carecrew ??= start().catch((error: unknown) => {
    holder.carecrew = undefined;
    throw error;
  });
  return holder.carecrew;
}
