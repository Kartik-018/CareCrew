import { Pipeline, type Services } from '@carecrew/agents';
import { StaffAuth } from '@carecrew/auth';
import { SimulatedWhatsAppChannel } from '@carecrew/channels';
import type { Env } from '@carecrew/config';
import { AdjustableClock } from '@carecrew/core';
import { DEMO_CLINIC_ID, DEMO_CLINIC_IDS, DEMO_PASSWORD, seedDemo } from '@carecrew/demo';
import { AnthropicLlmProvider, MockLlmProvider, type LlmProvider } from '@carecrew/llm';
import { MockEmailSender, MockSmsSender } from '@carecrew/notify';
import { PublicLinks } from '@carecrew/office';
import { Cipher } from '@carecrew/security';
import { copyClinic, InMemoryStore, type Store } from '@carecrew/store';
import { logError } from './log';
import { openStore, projectRoot } from './settings';

/** Something the person who installs CareCrew has to do first. The message says what. */
export class NotReadyError extends Error {}

/** Everything the web app and the worker need, made from the settings in `.env`. */
export interface Runtime {
  env: Env;
  store: Store;
  clock: AdjustableClock;
  pipeline: Pipeline;
  links: PublicLinks;
  cipher: Cipher;
  auth: StaffAuth;
  /** Codes sent in demo mode, shown on the simulator phone. */
  demoSms: MockSmsSender;
  /** Emails to staff in demo mode, shown in the demo inbox. */
  demoEmail: MockEmailSender;
  /** Which outside services are really connected. The others are played by the demo. */
  connected: Readonly<Record<ServiceName, boolean>>;
  /** Runs the planned work that is due. Does nothing if it is already running. */
  runDueJobs(): Promise<void>;
  /** Starts the demo again with new data and the real time. */
  resetDemo(): Promise<void>;
  close(): Promise<void>;
}

export const SERVICES = ['whatsapp', 'ai', 'database', 'sms', 'email', 'payments'] as const;
export type ServiceName = (typeof SERVICES)[number];

/** If time was skipped before a restart, carry on from there, so nothing appears to happen in the future. */
async function resumeClock(store: Store, clock: AdjustableClock): Promise<void> {
  const { agentRuns } = store.forClinic(DEMO_CLINIC_ID);
  const [latest] = await agentRuns.list({ descending: true, limit: 1 });
  if (latest && new Date(latest.createdAt) > clock.now()) clock.advanceTo(new Date(latest.createdAt));
}

/** Makes the demo data in memory first. That is faster, and nobody ever sees half of it. */
async function fillWithDemo(services: Services): Promise<void> {
  const fresh = new InMemoryStore();
  await seedDemo({ ...services, store: fresh, clock: new AdjustableClock() });
  for (const clinicId of await fresh.clinicIds()) await copyClinic(fresh, services.store, clinicId);
}

const demoClinicsIn = async (store: Store): Promise<string[]> => (await store.clinicIds()).filter((id) => DEMO_CLINIC_IDS.includes(id));

/** Takes the invented clinics out before a real clinic starts. Returns their ids. Their staff can no longer sign in. */
export async function removeDemo(env: Env, root: string = projectRoot()): Promise<string[]> {
  const store = await openStore(env, new Cipher(env.ENCRYPTION_KEY), root);
  try {
    const ids = await demoClinicsIn(store);
    for (const id of ids) await copyClinic(new InMemoryStore(), store, id);
    return ids;
  } finally {
    await store.close();
  }
}

function createLlm({ LLM_PROVIDER, ANTHROPIC_API_KEY, ANTHROPIC_MODEL, USD_TO_INR }: Env): LlmProvider {
  if (LLM_PROVIDER === 'mock' || ANTHROPIC_API_KEY === undefined) return new MockLlmProvider();
  return new AnthropicLlmProvider({ apiKey: ANTHROPIC_API_KEY, model: ANTHROPIC_MODEL, usdToInr: USD_TO_INR });
}

export async function createRuntime(env: Env, root: string = projectRoot()): Promise<Runtime> {
  if (env.CHANNEL_PROVIDER !== 'simulated' || env.SMS_PROVIDER !== 'mock' || env.EMAIL_PROVIDER !== 'mock') {
    throw new Error('WhatsApp, SMS and email are not built yet. Set CHANNEL_PROVIDER=simulated, SMS_PROVIDER=mock and EMAIL_PROVIDER=mock in .env');
  }
  const cipher = new Cipher(env.ENCRYPTION_KEY);
  const store = await openStore(env, cipher, root);
  if (!env.DEMO_MODE && (await demoClinicsIn(store)).length > 0) {
    await store.close();
    throw new NotReadyError('This data still holds the invented demo clinics. Run "pnpm demo:remove" once, or choose an empty database or DATA_DIR in .env');
  }
  const clock = new AdjustableClock();
  const [demoSms, demoEmail] = [new MockSmsSender(), new MockEmailSender()];
  const services: Services = { store, clock, cipher, channel: new SimulatedWhatsAppChannel(), sms: demoSms, llm: createLlm(env), appUrl: env.APP_URL, onError: logError };
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  const auth = new StaffAuth({ store, clock, email: demoEmail, secret: env.AUTH_SECRET, appUrl: env.APP_URL, google: clientId && clientSecret ? { clientId, clientSecret } : undefined, onError: logError });
  if (env.DEMO_MODE) {
    // The web app and the worker can start at the same moment.
    await store.exclusive('demo', async () => {
      if ((await store.clinicIds()).length === 0) await fillWithDemo(services);
      await auth.setDemoAccounts(DEMO_CLINIC_IDS, DEMO_PASSWORD);
    });
    await resumeClock(store, clock);
  }
  const pipeline = new Pipeline(services);
  const planCleanUp = async () => {
    for (const clinicId of await store.clinicIds()) await pipeline.outreach.scheduleCleanUp(clinicId);
    await auth.cleanUp();
  };
  await planCleanUp();

  // Planned work and a demo reset must never run at the same time.
  let running: Promise<unknown> | undefined;
  const runAlone = async (work: () => Promise<unknown>): Promise<void> => {
    const result = work();
    const done = result.catch(() => undefined).finally(() => running === done && (running = undefined));
    running = done;
    await result;
  };

  return {
    env,
    store,
    clock,
    pipeline,
    cipher,
    links: new PublicLinks(services, pipeline),
    auth,
    demoSms,
    demoEmail,
    connected: { whatsapp: false, ai: services.llm instanceof AnthropicLlmProvider, database: env.STORE_PROVIDER === 'postgres', sms: false, email: false, payments: false },
    runDueJobs: async () => {
      if (!running) await runAlone(() => pipeline.queue.runDue());
    },
    resetDemo: async () => {
      if (!env.DEMO_MODE) throw new Error('Only the demo can be started again');
      while (running) await running;
      await runAlone(async () => {
        await fillWithDemo(services);
        await auth.setDemoAccounts(DEMO_CLINIC_IDS, DEMO_PASSWORD);
        clock.reset();
        await planCleanUp();
      });
    },
    close: async () => {
      while (running) await running;
      await store.close();
    },
  };
}
