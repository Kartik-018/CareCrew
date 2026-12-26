// Prepares this folder: packages, .env with fresh secrets and, for PostgreSQL, the tables. Safe to run again: values that
// are already in .env stay as they are. "--env-only" only makes .env and needs nothing but Node.js.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAtLeast, pnpm, root } from './tools.mjs';

function stop(problem) {
  console.error(problem);
  process.exit(1);
}

const wanted = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).engines.node.replace('>=', '');
if (!isAtLeast(process.versions.node, wanted)) stop(`This is Node.js ${process.versions.node}, and CareCrew needs ${wanted} or later. Get it from https://nodejs.org`);

const onlyEnv = process.argv.includes('--env-only');
if (!onlyEnv && !pnpm('install', '--frozen-lockfile')) stop('The packages could not be installed. The reason is above.');

const path = join(root, '.env');
let text = readFileSync(existsSync(path) ? path : join(root, '.env.example'), 'utf8');
const created = [];
for (const name of ['ENCRYPTION_KEY', 'AUTH_SECRET']) {
  const line = new RegExp(`^${name}=(.*)$`, 'm');
  if (line.exec(text)?.[1]?.trim()) continue;
  const entry = `${name}=${randomBytes(32).toString('base64')}`;
  text = line.test(text) ? text.replace(line, () => entry) : `${text.trimEnd()}\n${entry}\n`;
  created.push(name);
}
if (created.length > 0) writeFileSync(path, text, { mode: 0o600 });
console.log(created.length > 0 ? `Created ${created.join(' and ')} in .env. Keep a safe copy: without ENCRYPTION_KEY the data cannot be read.` : 'The .env file is ready. Nothing was changed.');
if (onlyEnv) process.exit();

process.loadEnvFile(path);
// The demo file needs no tables and fills itself when the app starts.
if (process.env.STORE_PROVIDER === 'postgres') {
  if (!pnpm('run', 'db:migrate')) stop('The database is not ready. Check DATABASE_URL in .env, and run "pnpm run setup" again.');
  if (process.env.DEMO_MODE !== 'false' && !pnpm('run', 'db:seed')) stop('The demo data could not be added. The reason is above.');
}
console.log(`\nReady. Start with "pnpm dev", then open ${process.env.APP_URL || 'http://localhost:3000'}`);
