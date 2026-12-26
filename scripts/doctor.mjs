// Says what is ready and how to fix the rest. Changes nothing. The first part works before anything is installed.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { isAtLeast, pnpmCommand, root } from './tools.mjs';

let problems = 0;
const ok = (text) => console.log(`  ok    ${text}`);
const note = (text) => console.log(`  note  ${text}`);
const fix = (text, how) => {
  problems++;
  console.log(`  FIX   ${text}\n        ${how}`);
};

const { engines, packageManager } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const wantedPnpm = packageManager.split('@')[1].split('+')[0];

console.log('\nThis computer');
const wantedNode = engines.node.replace('>=', '');
if (isAtLeast(process.versions.node, wantedNode)) ok(`Node.js ${process.versions.node}`);
else fix(`Node.js ${process.versions.node} is too old. CareCrew needs ${wantedNode} or later.`, 'Get it from https://nodejs.org');

const { command, args, shell } = pnpmCommand(['--version']);
const pnpmVersion = spawnSync(command, args, { cwd: root, shell, encoding: 'utf8' }).stdout?.trim();
if (pnpmVersion === wantedPnpm) ok(`pnpm ${pnpmVersion}`);
else fix(pnpmVersion ? `This is pnpm ${pnpmVersion}, and CareCrew uses ${wantedPnpm}.` : 'pnpm was not found.', 'Run "corepack enable" once. It then picks the right version by itself.');

const isInstalled = existsSync(join(root, 'node_modules/tsx'));
if (isInstalled) ok('The packages are installed');
else fix('The packages are not installed.', 'Run "pnpm run setup"');

const envFile = join(root, '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
  ok('The .env file is there');
} else fix('There is no .env file.', 'Run "pnpm run setup"');

try {
  const tracked = execFileSync('git', ['ls-files', '--', '.env', 'data', '*.enc'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (tracked) fix(`Git keeps files that must stay private: ${tracked.replaceAll('\n', ', ')}`, 'Run "git rm --cached" on them, and make new secrets if they were ever pushed.');
  else ok('Git does not keep .env or the data');
} catch {
  // A copy of this folder without Git is fine too.
}

/** Whether a program could listen here. */
const isFree = (port) =>
  new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, 'localhost', () => server.close(() => resolve(true)));
  });

let isRunning = false;
const { protocol, hostname, port: portText, origin } = new URL(URL.canParse(process.env.APP_URL ?? '') ? process.env.APP_URL : 'http://localhost:3000');
if (hostname === 'localhost') {
  const port = Number(portText) || (protocol === 'https:' ? 443 : 80);
  if (await isFree(port)) ok(`Port ${port} is free for "pnpm dev"`);
  else {
    const answer = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(15_000) }).then((response) => response.json(), () => undefined);
    isRunning = answer?.status === 'ok';
    if (isRunning) ok(`CareCrew is running at ${origin}`);
    else if (answer?.status === 'down') fix(`CareCrew is running at ${origin}, but it cannot reach its data.`, 'The window in which it runs says why.');
    else fix(`Another program uses port ${port}.`, `Stop that program. Or set APP_URL=http://localhost:${port + 1} in .env, and start with "pnpm dev -- --port ${port + 1}"`);
  }
  if (isRunning && process.env.JOB_RUNNER !== 'worker') note('Reminders and other planned work run inside the app');
}

if (isInstalled && existsSync(envFile)) {
  const { status } = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'apps/worker/src/cli.ts', 'doctor', ...(isRunning ? ['--app-is-running'] : [])], { cwd: root, stdio: 'inherit' });
  if (status !== 0) problems++;
}
console.log(problems === 0 ? '\nEverything is ready.\n' : '\nPlease fix the lines marked FIX, and run this again.\n');
process.exit(problems === 0 ? 0 : 1);
