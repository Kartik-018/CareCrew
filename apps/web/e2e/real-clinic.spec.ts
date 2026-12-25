import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers';

const PASSWORD = 'mango river 47 lamp';
const root = join(import.meta.dirname, '../../..');
const NUMBER_ID = '100000000000001';
const APP_SECRET = 'test-app-secret';
const VERIFY_TOKEN = 'test-verify-token';
let server: ChildProcess | undefined;
let whatsapp: Server | undefined;
let origin: string;
let link: string;
/** What the app sent to WhatsApp. */
const calls: { path: string; body: { to?: string; text?: { body: string }; name?: string; language?: string } }[] = [];

/** Plays WhatsApp: accepts every message, and approves every template. */
async function startWhatsApp(): Promise<string> {
  whatsapp = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const path = request.url ?? '';
      const templates = calls.filter((call) => call.path.endsWith('/message_templates')).map(({ body }) => ({ name: body.name, language: body.language, status: 'APPROVED', category: 'UTILITY' }));
      if (request.method === 'POST') calls.push({ path, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as (typeof calls)[number]['body'] });
      const answer = request.method === 'GET' ? { data: templates } : path.endsWith('/messages') ? { messages: [{ id: `wamid.out${calls.length}` }] } : { id: '1', status: 'PENDING', category: 'UTILITY' };
      response.setHeader('content-type', 'application/json').end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => whatsapp?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(whatsapp.address() as AddressInfo).port}`;
}

// The later tests sign in with the password from the first one.
test.describe.configure({ mode: 'serial' });

// A second copy of the app, set up as a real clinic would do it: demo mode off, WhatsApp keys, and a clinic made with the command.
test.beforeAll(async () => {
  const port = Number(process.env['E2E_PORT'] ?? 3199) + 400;
  origin = `http://localhost:${port}`;
  const env = {
    ...process.env,
    DEMO_MODE: 'false',
    DATA_DIR: mkdtempSync(join(tmpdir(), 'carecrew-e2e-real-')),
    APP_URL: origin,
    STORE_PROVIDER: 'json',
    CHANNEL_PROVIDER: 'whatsapp',
    WHATSAPP_ACCESS_TOKEN: 'test-token',
    WHATSAPP_PHONE_NUMBER_ID: NUMBER_ID,
    WHATSAPP_BUSINESS_ACCOUNT_ID: '100000000000002',
    WHATSAPP_APP_SECRET: APP_SECRET,
    WHATSAPP_VERIFY_TOKEN: VERIFY_TOKEN,
    FAKE_WHATSAPP_URL: await startWhatsApp(),
    NODE_OPTIONS: `--import=${pathToFileURL(join(import.meta.dirname, 'fake-whatsapp.mjs')).href}`,
    JOB_RUNNER: 'web',
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    AUTH_SECRET: 'end-to-end-test-secret-not-used-anywhere-else',
  };
  const answers = { name: 'Second Demo', kind: 'clinic', city: 'Demo City', address: '1 Example Road', phone: '10000 00200', 'admin-name': 'Uma Demo', 'admin-email': 'uma@second.example' };
  const command = ['node_modules/tsx/dist/cli.mjs', 'apps/worker/src/cli.ts', 'create-clinic', ...Object.entries(answers).flatMap(([name, value]) => [`--${name}`, value])];
  link = /http\S+/.exec(execFileSync(process.execPath, command, { cwd: root, env, encoding: 'utf8' }))?.[0] ?? '';
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', String(port)], { cwd: join(root, 'apps/web'), env, stdio: 'ignore' });
  await expect.poll(() => fetch(`${origin}/sign-in`).then((answer) => answer.status, () => 0), { timeout: 20_000 }).toBe(200);
});
test.afterAll(() => {
  server?.kill();
  whatsapp?.close();
});

async function signIn(page: Page, email = 'uma@second.example'): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/home`);
}

async function choosePassword(page: Page, invitation: string): Promise<void> {
  await page.goto(invitation);
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.getByRole('link', { name: 'Sign in' }).click();
}

test('a real clinic starts empty, without anything from the demo', async ({ page }) => {
  await page.goto(`${origin}/sign-in`);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(/demo/i)).toHaveCount(0);

  await choosePassword(page, link);
  await signIn(page);
  await expect(page.getByText('Uma Demo').first()).toBeVisible();
  await expect(page.getByLabel('View demo as')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Simulator' })).toHaveCount(0);

  for (const path of ['/simulator', '/demo-inbox']) expect((await page.request.get(`${origin}${path}`)).status(), path).toBe(404);
  for (const path of ['/emergencies', '/agents', '/knowledge', '/templates', '/privacy', '/logs', '/onboarding', '/settings', '/settings/data', '/settings/connections', '/settings/staff']) {
    await page.goto(`${origin}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto(`${origin}/settings/data`);
  await expect(page.getByRole('button', { name: 'Start again' })).toHaveCount(0);
  await page.goto(`${origin}/home`);
  await page.getByRole('link', { name: 'Open the set-up guide' }).click();
  await expect(page.getByText('2 of 6 done')).toBeVisible();
});

test('a patient on WhatsApp gets an answer, and the new receptionist sees it in the inbox', async ({ page, browser }) => {
  const webhook = `${origin}/api/whatsapp`;
  const confirm = (token: string) => page.request.get(webhook, { params: { 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '1158201444' } });
  expect(await (await confirm(VERIFY_TOKEN)).text()).toBe('1158201444');
  expect((await confirm('guess')).status()).toBe(403);

  const deliver = async (value: object, secret = APP_SECRET) => {
    const data = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '100000000000002', changes: [{ field: 'messages', value: { metadata: { phone_number_id: NUMBER_ID }, ...value } }] }] });
    const signature = createHmac('sha256', secret).update(data).digest('hex');
    return (await page.request.post(webhook, { data, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${signature}` } })).status();
  };
  const now = String(Math.floor(Date.now() / 1000));
  const message = { contacts: [{ wa_id: '911000900001', profile: { name: 'Demo Patient' } }], messages: [{ from: '911000900001', id: 'wamid.in1', timestamp: now, type: 'text', text: { body: 'Clinic ka address kya hai?' } }] };
  expect(await deliver(message, 'another secret')).toBe(401);
  expect(await deliver(message)).toBe(200);
  await expect.poll(() => calls.filter(({ path }) => path.endsWith(`/${NUMBER_ID}/messages`)).map(({ body }) => body)).toMatchObject([{ to: '+911000900001', text: { body: expect.stringContaining('1 Example Road') } }]);
  await deliver({ statuses: [{ id: 'wamid.out1', status: 'read', timestamp: now }] });

  await page.goto(`${origin}/sign-in`);
  await signIn(page);
  await page.goto(`${origin}/settings/staff`);
  await page.locator('summary').filter({ hasText: 'Add a person' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add a person' }) });
  await form.getByLabel('Name').fill('Ravi Demo');
  await form.getByLabel('Email').fill('ravi@second.example');
  await form.locator('select[name=role]').selectOption({ label: 'Receptionist' });
  await form.getByRole('button', { name: 'Add a person' }).click();
  const invitation = (await page.getByText(/\/set-password\?token=/).textContent()) ?? '';
  const desk = await browser.newPage();
  await choosePassword(desk, invitation);
  await signIn(desk, 'ravi@second.example');
  await desk.goto(`${origin}/inbox`);
  await desk.getByRole('link', { name: /Demo Patient/ }).click();
  await expect(desk.getByText('Clinic ka address kya hai?').last()).toBeVisible();
  await expect(desk.getByText(/1 Example Road/).last()).toBeVisible();
  await expect(desk.getByText('· Read', { exact: true })).toBeVisible();
  await desk.close();
});

test('the administrator sends the message templates to WhatsApp', async ({ page }) => {
  await page.goto(`${origin}/sign-in`);
  await signIn(page);
  await page.goto(`${origin}/templates`);
  await expect(page.getByRole('heading', { name: /^0 of \d+ messages are approved$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Send to WhatsApp and check' }).click();
  await expect(page.getByText(/^Done\. \d+ sent, 0 refused\.$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^(\d+) of \1 messages are approved$/ })).toBeVisible();

  await page.goto(`${origin}/settings/connections`);
  await expect(page.getByRole('listitem').filter({ hasText: 'WhatsApp' }).getByText('Connected', { exact: true })).toBeVisible();
});
