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
import { copyClinic, InMemoryStore, JsonFileStore, type Store } from '@carecrew/store';

export interface Runtime {
  env: Env;
  store: Store;
  clock: AdjustableClock;
  pipeline: Pipeline;
  links: PublicLinks;
  cipher: Cipher;
  /** Codes sent in demo mode, shown on the simulator phone. */
  demoSms: MockSmsSender;
  /** Which outside services are really connected. The others are played by the demo. */
  connected: Readonly<Record<ServiceName, boolean>>;
  /** Starts the demo again with new data and the real time. */
  resetDemo(): Promise<void>;
}

export const SERVICES = ['whatsapp', 'ai', 'database', 'sms', 'email', 'payments'] as const;
export type ServiceName = (typeof SERVICES)[number];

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
  if (env.STORE_PROVIDER !== 'json' || env.CHANNEL_PROVIDER !== 'simulated' || env.SMS_PROVIDER !== 'mock' || env.EMAIL_PROVIDER !== 'mock') {
    throw new Error('Only the demo services are built so far. Set STORE_PROVIDER=json, CHANNEL_PROVIDER=simulated, SMS_PROVIDER=mock and EMAIL_PROVIDER=mock in .env');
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
  const planCleanUp = async () => {
    for (const clinicId of await store.clinicIds()) await pipeline.outreach.scheduleCleanUp(clinicId);
  };
  await planCleanUp();

  // Planned work and a demo reset must never run at the same time.
  let running: Promise<unknown> | undefined;
  const runAlone = <T>(work: () => Promise<T>): Promise<T> => {
    const result = work();
    const done = result.catch(() => undefined).finally(() => running === done && (running = undefined));
    running = done;
    return result;
  };
  setInterval(() => {
    if (!running) runAlone(() => pipeline.queue.runDue()).catch(logError);
  }, JOB_CHECK_MS).unref();

  const resetDemo = async () => {
    if (!env.DEMO_MODE) throw new Error('Only the demo can be started again');
    while (running) await running;
    await runAlone(async () => {
      // The new data is made apart first, so open pages never see half of it.
      const fresh = new InMemoryStore();
      await seedDemo({ ...services, store: fresh, clock: new AdjustableClock() });
      for (const clinicId of await fresh.clinicIds()) await copyClinic(fresh, store, clinicId);
      clock.reset();
      await planCleanUp();
    });
  };
  const connected = { whatsapp: false, ai: services.llm instanceof AnthropicLlmProvider, database: false, sms: false, email: false, payments: false };
  return { env, store, clock, pipeline, cipher, links: new PublicLinks(services, pipeline), demoSms, connected, resetDemo };
}

export function getRuntime(): Promise<Runtime> {
  holder.carecrew ??= start().catch((error: unknown) => {
    holder.carecrew = undefined;
    throw error;
  });
  return holder.carecrew;
}
