// Shared by the scripts in this folder. Uses Node.js alone, because setup and doctor run before anything is installed.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

export const root = join(import.meta.dirname, '..');

/** How to start pnpm. A script that pnpm started is told where pnpm is, so this also works if "pnpm" is not on the PATH. */
export function pnpmCommand(args) {
  const path = process.env.npm_execpath ?? '';
  // On Windows "pnpm" is a batch file, which only a shell can start. The arguments are fixed words from these scripts.
  return /pnpm\.[cm]?js$/.test(path) ? { command: process.execPath, args: [path, ...args], shell: false } : { command: ['pnpm', ...args].join(' '), args: [], shell: true };
}

/** Runs pnpm and shows what it says. Returns whether it worked. */
export function pnpm(...args) {
  const { command, args: all, shell } = pnpmCommand(args);
  return spawnSync(command, all, { cwd: root, stdio: 'inherit', shell }).status === 0;
}

/** Whether a version such as "22.21.1" is at least the wanted one. */
export function isAtLeast(version, wanted) {
  const [have, need] = [version, wanted].map((text) => text.split('.').map(Number));
  for (let part = 0; part < need.length; part++) if (have[part] !== need[part]) return have[part] > need[part];
  return true;
}
