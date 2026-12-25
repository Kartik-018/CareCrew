import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const root = join(import.meta.dirname, '../..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const config: NextConfig = {
  transpilePackages: ['agents', 'channels', 'config', 'core', 'demo', 'notify', 'office', 'safety', 'security', 'store'].map((name) => `@carecrew/${name}`),
  turbopack: { root },
  poweredByHeader: false,
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
