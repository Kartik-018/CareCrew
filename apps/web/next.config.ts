import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const root = join(import.meta.dirname, '../..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config: NextConfig = {
  transpilePackages: ['agents', 'auth', 'channels', 'config', 'core', 'demo', 'llm', 'notify', 'office', 'runtime', 'safety', 'security', 'store'].map((name) => `@carecrew/${name}`),
  turbopack: { root },
  // PGlite loads its own files at run time, so it cannot be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  // Patients can add 5 earlier reports of 10 MB each. The files are checked again in `packages/office`.
  experimental: { serverActions: { bodySizeLimit: '52mb' } },
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
