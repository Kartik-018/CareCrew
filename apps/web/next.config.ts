import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const root = join(import.meta.dirname, '../..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** For every answer. The content policy differs for each request, so `src/proxy.ts` adds it. */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  // Nothing here belongs in a search engine, least of all a patient's link.
  'X-Robots-Tag': 'noindex, nofollow',
};

const config: NextConfig = {
  headers: () => Promise.resolve([{ source: '/:path*', headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) }]),
  // The Docker image holds only the files that the app really uses.
  ...(process.env['CARECREW_STANDALONE'] === 'true' && { output: 'standalone' as const, outputFileTracingRoot: root }),
  transpilePackages: ['agents', 'auth', 'channels', 'config', 'core', 'demo', 'llm', 'notify', 'office', 'runtime', 'safety', 'security', 'store'].map((name) => `@carecrew/${name}`),
  turbopack: { root },
  // PGlite loads its own files at run time, so it cannot be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  // The badge of the development server would cover a corner of the demo. Errors still show.
  devIndicators: false,
  // `next dev` would add its own notes for AI tools to this folder.
  agentRules: false,
  // Patients can add 5 earlier reports of 10 MB each. The files are checked again in `packages/office`.
  experimental: { serverActions: { bodySizeLimit: '52mb' }, agentUpgrade: false },
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
