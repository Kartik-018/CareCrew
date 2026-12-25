import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Another port lets two test files run at the same time, each with its own server and data.
const port = Number(process.env['E2E_PORT'] ?? 3199);
// Tests the app on PostgreSQL instead of the encrypted file. The tables must be there already.
const database = process.env['E2E_DATABASE_URL'];

/** Runs against the production build (`pnpm build` first) with its own temporary data. */
export default defineConfig({
  testDir: 'apps/web/e2e',
  // All tests share one clinic and one clock, so they run in order.
  workers: 1,
  timeout: 25_000,
  // On GitHub, failures also show on the page of the run.
  reporter: process.env['CI'] ? [['list'], ['github']] : [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: `node node_modules/next/dist/bin/next start -H localhost -p ${port}`,
    cwd: join(import.meta.dirname, 'apps/web'),
    url: `http://localhost:${port}/sign-in`,
    timeout: 30_000,
    env: {
      DATA_DIR: mkdtempSync(join(tmpdir(), 'carecrew-e2e-')),
      APP_URL: `http://localhost:${port}`,
      DEMO_MODE: 'true',
      STORE_PROVIDER: database ? 'postgres' : 'json',
      DATABASE_URL: database ?? '',
      JOB_RUNNER: 'web',
      CHANNEL_PROVIDER: 'simulated',
      // Test-only values. They protect nothing but the temporary data above.
      ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      AUTH_SECRET: 'end-to-end-test-secret-not-used-anywhere-else',
    },
  },
});
