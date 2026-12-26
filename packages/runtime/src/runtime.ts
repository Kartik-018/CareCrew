import { Pipeline, TemplateSync, type Services } from '@carecrew/agents';
import { StaffAuth } from '@carecrew/auth';
import { isInventedPhone, SimulatedWhatsAppChannel } from '@carecrew/channels';
import type { Env } from '@carecrew/config';
import { AdjustableClock } from '@carecrew/core';
import { DEMO_CLINIC_ID, DEMO_CLINIC_IDS, DEMO_PASSWORD, seedDemo } from '@carecrew/demo';
import { AnthropicLlmProvider, MockLlmProvider, type LlmProvider } from '@carecrew/llm';
import { MockEmailSender, MockSmsSender, Msg91SmsSender, SmtpEmailSender, type EmailSender, type SmsSender } from '@carecrew/notify';
import { DemoPayments, PublicLinks } from '@carecrew/office';
import { Cipher } from '@carecrew/security';
import { copyClinic, InMemoryStore, type Store } from '@carecrew/store';
import { logError } from './log';
import { openStore, projectRoot } from './settings';
import { clinicOfNumber, connectWhatsApp, NotReadyError, WhatsAppInbox } from './whatsapp';

/** Everything the web app and the worker need, made from the settings in `.env`. */
export interface Runtime {
  env: Env;
  store: Store;
  clock: AdjustableClock;
  pipeline: Pipeline;
  links: PublicLinks;
  cipher: Cipher;
  auth: StaffAuth;
  /** Takes messages from WhatsApp. Missing while WhatsApp is simulated. */
  whatsapp?: WhatsAppInbox;
  templateSync?: TemplateSync;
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
  /** Fails if the data cannot be reached. Work that is late means that no program runs the planned work. */
  health(): Promise<{ plannedWork: 'on_time' | 'late' }>;
  close(): Promise<void>;
}

const LATE_MS = 10 * 60_000;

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

export const isDemoClinic = (clinicId: string): boolean => DEMO_CLINIC_IDS.includes(clinicId);
const demoClinicsIn = async (store: Store): Promise<string[]> => (await store.clinicIds()).filter(isDemoClinic);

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

/** With a real SMS service, codes for the invented patients of the demo still appear on the simulator phone. */
function createSms({ SMS_PROVIDER, MSG91_AUTH_KEY, MSG91_TEMPLATE_ID, MSG91_REMINDER_TEMPLATE_ID, DEMO_MODE }: Env, demo: MockSmsSender): SmsSender {
  if (SMS_PROVIDER === 'mock' || !MSG91_AUTH_KEY || !MSG91_TEMPLATE_ID) return demo;
  const real = new Msg91SmsSender({ authKey: MSG91_AUTH_KEY, codeTemplateId: MSG91_TEMPLATE_ID, reminderTemplateId: MSG91_REMINDER_TEMPLATE_ID });
  return DEMO_MODE ? { name: real.name, send: (message) => (isInventedPhone(message.to) ? demo : real).send(message) } : real;
}

/** Addresses that end in ".example" belong to nobody, so the demo's emails stay in the demo inbox. */
function createEmail({ DEMO_MODE, EMAIL_PROVIDER, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM }: Env, demo: MockEmailSender): EmailSender {
  if (EMAIL_PROVIDER === 'mock' || !SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !EMAIL_FROM) return demo;
  const real = new SmtpEmailSender({ host: SMTP_HOST, port: SMTP_PORT, user: SMTP_USER, password: SMTP_PASSWORD, from: EMAIL_FROM });
  return DEMO_MODE ? { name: real.name, send: (message) => (message.to.endsWith('.example') ? demo : real).send(message) } : real;
}

/** `request` replaces the network in tests. */
export async function createRuntime(env: Env, root: string = projectRoot(), { request }: { request?: typeof fetch } = {}): Promise<Runtime> {
  const cipher = new Cipher(env.ENCRYPTION_KEY);
  const store = await openStore(env, cipher, root);
  if (!env.DEMO_MODE && (await demoClinicsIn(store)).length > 0) {
    await store.close();
    throw new NotReadyError('This data still holds the invented demo clinics. Run "pnpm demo:remove" once, or choose an empty database or DATA_DIR in .env');
  }
  const clock = new AdjustableClock();
  const [demoSms, demoEmail] = [new MockSmsSender(), new MockEmailSender()];
  const [sms, email] = [createSms(env, demoSms), createEmail(env, demoEmail)];
  const isOnWhatsApp = env.CHANNEL_PROVIDER === 'whatsapp';
  const { channel, templates } = isOnWhatsApp ? connectWhatsApp(env, store, request) : { channel: new SimulatedWhatsAppChannel(), templates: undefined };
  const services: Services = { store, clock, cipher, channel, templates, sms, llm: createLlm(env), appUrl: env.APP_URL, onError: logError };
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  const auth = new StaffAuth({ store, clock, email, secret: env.AUTH_SECRET, appUrl: env.APP_URL, google: clientId && clientSecret ? { clientId, clientSecret } : undefined, onError: logError });
  if (env.DEMO_MODE) {
    // The web app and the worker can start at the same moment.
    await store.exclusive('demo', async () => {
      if ((await store.clinicIds()).length === 0) await fillWithDemo(services);
      await auth.setDemoAccounts(DEMO_CLINIC_IDS, DEMO_PASSWORD);
    });
    await resumeClock(store, clock);
  }
  const pipeline = new Pipeline(services);
  const templateSync = TemplateSync.from(services);
  const planCleanUp = async () => {
    const clinicIds = await store.clinicIds();
    for (const clinicId of clinicIds) await pipeline.outreach.scheduleCleanUp(clinicId);
    if (isOnWhatsApp && !env.DEMO_MODE && clinicIds.length > 0) await clinicOfNumber(env, store).then((id) => pipeline.outreach.scheduleTemplateCheck(id), logError);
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
    links: new PublicLinks(services, pipeline, env.DEMO_MODE ? new DemoPayments() : undefined),
    auth,
    whatsapp: isOnWhatsApp ? new WhatsAppInbox({ env, store, pipeline, templates: templateSync }) : undefined,
    templateSync,
    demoSms,
    demoEmail,
    connected: { whatsapp: isOnWhatsApp, ai: services.llm instanceof AnthropicLlmProvider, database: env.STORE_PROVIDER === 'postgres', sms: sms !== demoSms, email: email !== demoEmail, payments: false },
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
    health: async () => {
      // Reads the database, so this also says whether the data can be reached.
      const next = await store.jobs.nextRunAt();
      return { plannedWork: next && clock.now().getTime() - next.getTime() > LATE_MS ? 'late' : 'on_time' };
    },
    close: async () => {
      while (running) await running;
      await store.close();
    },
  };
}
