import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from './helpers';

const PASSWORD = 'mango river 47 lamp';
const root = join(import.meta.dirname, '../../..');
let server: ChildProcess | undefined;
let origin: string;
let link: string;

// A second copy of the app, set up as a real clinic would do it: demo mode off, and a clinic made with the command.
test.beforeAll(async () => {
  const port = Number(process.env['E2E_PORT'] ?? 3199) + 400;
  origin = `http://localhost:${port}`;
  const env = {
    ...process.env,
    DEMO_MODE: 'false',
    DATA_DIR: mkdtempSync(join(tmpdir(), 'carecrew-e2e-real-')),
    APP_URL: origin,
    STORE_PROVIDER: 'json',
    CHANNEL_PROVIDER: 'simulated',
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
});

test('a real clinic starts empty, without anything from the demo', async ({ page }) => {
  await page.goto(`${origin}/sign-in`);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(/demo/i)).toHaveCount(0);

  await page.goto(link);
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password again').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email').fill('uma@second.example');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(`${origin}/home`);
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
