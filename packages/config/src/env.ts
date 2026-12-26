import { z } from 'zod';
import { AI_MODEL_NAMES, DEFAULT_AI_MODEL } from './models';

const optionalText = z.string().trim().min(1).optional();
const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

function isEncryptionKey(value: string): boolean {
  return /^[A-Za-z0-9+/]{43}=$/.test(value);
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url().default('http://localhost:3000'),
  DEMO_MODE: flag.default(true),
  /** Folder for the encrypted demo file. The default is `data` in the project folder. */
  DATA_DIR: optionalText,

  ENCRYPTION_KEY: z
    .string({ error: 'is missing. Run "pnpm run setup" to create one' })
    .refine(isEncryptionKey, 'must be 32 random bytes in base64. Run "pnpm run setup" to create one'),
  AUTH_SECRET: z
    .string({ error: 'is missing. Run "pnpm run setup" to create one' })
    .min(32, 'must be at least 32 characters. Run "pnpm run setup" to create one'),

  STORE_PROVIDER: z.enum(['json', 'postgres']).default('json'),
  /** Which program runs planned work such as reminders. The worker needs a database that both programs can reach. */
  JOB_RUNNER: z.enum(['web', 'worker']).default('web'),
  /** Lets staff sign in with Google. Only people the clinic has added can use it. */
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  LLM_PROVIDER: z.enum(['mock', 'anthropic']).default('mock'),
  CHANNEL_PROVIDER: z.enum(['simulated', 'whatsapp']).default('simulated'),
  EMAIL_PROVIDER: z.enum(['mock', 'smtp']).default('mock'),
  SMS_PROVIDER: z.enum(['mock', 'msg91']).default('mock'),

  DATABASE_URL: optionalText,
  /** The certificate of the database host, if it signs its own. Hosts often give it as one line with \n in it. */
  DATABASE_CA_CERT: optionalText.transform((value) => value?.replaceAll('\\n', '\n')),
  /** The request header in which the host puts the visitor's address. Used to limit guessing and floods. */
  CLIENT_ADDRESS_HEADER: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, 'must be the name of a header').default('x-forwarded-for'),
  /** Gets a short note when something fails, without patient data. Works with Slack, Google Chat and similar. */
  ERROR_WEBHOOK_URL: z.url({ protocol: /^https$/, error: 'must be an address that starts with https://' }).optional(),
  ANTHROPIC_API_KEY: optionalText,
  ANTHROPIC_MODEL: z.enum(AI_MODEL_NAMES).default(DEFAULT_AI_MODEL),
  /** Rupees per US dollar, used only to estimate the cost of AI. */
  USD_TO_INR: z.coerce.number().positive().default(90),
  WHATSAPP_ACCESS_TOKEN: optionalText,
  WHATSAPP_PHONE_NUMBER_ID: optionalText,
  WHATSAPP_BUSINESS_ACCOUNT_ID: optionalText,
  WHATSAPP_APP_SECRET: optionalText,
  WHATSAPP_VERIFY_TOKEN: optionalText,
  /** Which clinic the WhatsApp number belongs to. Needed only when there are several clinics. */
  WHATSAPP_CLINIC_ID: optionalText,
  SMTP_HOST: optionalText,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
  EMAIL_FROM: optionalText,
  MSG91_AUTH_KEY: optionalText,
  MSG91_TEMPLATE_ID: optionalText,
  /** Lets a visit reminder go by SMS when WhatsApp could not deliver it. */
  MSG91_REMINDER_TEMPLATE_ID: optionalText,
});

export type Env = z.infer<typeof envSchema>;

/** Keys each real service needs before it can be switched on. */
export const REQUIRED_KEYS = [
  { variable: 'STORE_PROVIDER', value: 'postgres', keys: ['DATABASE_URL'] },
  { variable: 'LLM_PROVIDER', value: 'anthropic', keys: ['ANTHROPIC_API_KEY'] },
  {
    variable: 'CHANNEL_PROVIDER',
    value: 'whatsapp',
    keys: [
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_BUSINESS_ACCOUNT_ID',
      'WHATSAPP_APP_SECRET',
      'WHATSAPP_VERIFY_TOKEN',
    ],
  },
  {
    variable: 'EMAIL_PROVIDER',
    value: 'smtp',
    keys: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM'],
  },
  { variable: 'SMS_PROVIDER', value: 'msg91', keys: ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] },
] as const satisfies readonly { variable: keyof Env; value: string; keys: readonly (keyof Env)[] }[];

export class EnvError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`CareCrew cannot start because its settings need fixing:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EnvError';
    this.problems = problems;
  }
}

/** Whether what people send to this address is protected on its way. */
function isPrivate(appUrl: string): boolean {
  const { protocol, hostname } = new URL(appUrl);
  return protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

/** Validates settings. Problems name the variable and never include its value. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''));
  const result = envSchema.safeParse(filled);
  const problems = result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);

  for (const rule of REQUIRED_KEYS) {
    if (filled[rule.variable] !== rule.value) continue;
    for (const key of rule.keys) {
      if (filled[key] === undefined) {
        problems.push(`${key} is missing. It is needed because ${rule.variable}=${rule.value}. See BROWSER_SETUP.md`);
      }
    }
  }

  if ((filled['GOOGLE_CLIENT_ID'] === undefined) !== (filled['GOOGLE_CLIENT_SECRET'] === undefined)) {
    problems.push('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set, or both be blank. See BROWSER_SETUP.md');
  }
  if (result.success && !result.data.DEMO_MODE && !isPrivate(result.data.APP_URL)) {
    problems.push('APP_URL must start with https:// when DEMO_MODE=false, because patient data travels over it');
  }
  if (filled['JOB_RUNNER'] === 'worker' && !/^postgres(ql)?:/.test(filled['DATABASE_URL'] ?? '')) {
    problems.push('JOB_RUNNER=worker needs STORE_PROVIDER=postgres and a DATABASE_URL that starts with postgres://');
  }

  if (!result.success || problems.length > 0) throw new EnvError(problems);
  return result.data;
}
