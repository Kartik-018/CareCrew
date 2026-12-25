import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const port = 3199;

/** Runs against the production build (`pnpm build` first) with its own temporary data. */
export default defineConfig({
  testDir: 'apps/web/e2e',
  // All tests share one clinic and one clock, so they run in order.
  workers: 1,
  timeout: 25_000,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${port}`,
    cwd: join(import.meta.dirname, 'apps/web'),
    url: `http://localhost:${port}/home`,
    timeout: 30_000,
    env: {
      DATA_DIR: mkdtempSync(join(tmpdir(), 'carecrew-e2e-')),
      DEMO_MODE: 'true',
      STORE_PROVIDER: 'json',
      CHANNEL_PROVIDER: 'simulated',
      // Test-only values. They protect nothing but the temporary data above.
      ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      AUTH_SECRET: 'end-to-end-test-secret-not-used-anywhere-else',
    },
  },
});
